namespace Starbook.Api;

/// <summary>
/// The to-do list of each space, held in memory and written through to <c>data/todos/&lt;slug&gt;.json</c>.
/// Kept out of the space file on purpose: ticking an item off must not bump the space's version, or it would turn
/// a tile edit open on another device into a <c>409</c>. Changes are per item, so they need no version check.
/// </summary>
public sealed class TodoStore
{
    public const int MaxTextLength = 500;

    private readonly string _dir;
    private readonly TimeProvider _clock;
    private readonly SemaphoreSlim _writeLock = new(1, 1);

    /// <summary>Lists are replaced, never mutated, so a read is a lock-free snapshot.</summary>
    private volatile Dictionary<string, IReadOnlyList<TodoItem>> _lists = new(StringComparer.Ordinal);

    private TodoStore(string dataPath, TimeProvider clock)
    {
        _dir = Path.Combine(dataPath, "todos");
        _clock = clock;
    }

    public static async Task<TodoStore> OpenAsync(string dataPath, TimeProvider? clock = null, CancellationToken ct = default)
    {
        var store = new TodoStore(dataPath, clock ?? TimeProvider.System);
        Directory.CreateDirectory(store._dir);
        foreach (var file in Directory.EnumerateFiles(store._dir, "*.json"))
        {
            var list = await JsonFile.ReadAsync(file, FileJsonContext.Default.TodoFile, ct)
                ?? throw new InvalidDataException($"Empty to-do file: {file}");
            store._lists[Path.GetFileNameWithoutExtension(file)] = list.Items;
        }
        return store;
    }

    /// <summary>A space without a file simply has an empty list.</summary>
    public IReadOnlyList<TodoItem> Get(string slug) => _lists.GetValueOrDefault(slug) ?? [];

    /// <returns>The trimmed text on one line, or <c>null</c> when it is empty or too long.</returns>
    public static string? CleanText(string? text)
    {
        var clean = string.Join(' ', (text ?? "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        return clean.Length is > 0 and <= MaxTextLength ? clean : null;
    }

    /// <param name="text">Already cleaned with <see cref="CleanText"/>.</param>
    public Task<IReadOnlyList<TodoItem>> AddAsync(string slug, string text, bool urgent, CancellationToken ct = default) =>
        ChangeAsync(slug, items =>
        {
            items.Add(new TodoItem($"d_{Guid.NewGuid().ToString("N")[..8]}", text, urgent, _clock.GetUtcNow()));
            return true;
        }, ct)!;

    /// <param name="patch">Its text, if any, already cleaned with <see cref="CleanText"/>.</param>
    /// <returns>The whole list, or <c>null</c> when there is no item <paramref name="id"/>.</returns>
    public Task<IReadOnlyList<TodoItem>?> UpdateAsync(string slug, string id, TodoPatch patch, CancellationToken ct = default) =>
        ChangeAsync(slug, items =>
        {
            var index = items.FindIndex(i => i.Id == id);
            if (index < 0) return false;
            var item = items[index];
            items[index] = item with
            {
                Text = patch.Text ?? item.Text,
                Urgent = patch.Urgent ?? item.Urgent,
                // Ticking an item that is already done keeps the original time.
                DoneAt = patch.Done switch
                {
                    true => item.DoneAt ?? _clock.GetUtcNow(),
                    false => null,
                    null => item.DoneAt,
                },
            };
            return true;
        }, ct);

    /// <returns>The whole list, or <c>null</c> when there is no item <paramref name="id"/>.</returns>
    public Task<IReadOnlyList<TodoItem>?> RemoveAsync(string slug, string id, CancellationToken ct = default) =>
        ChangeAsync(slug, items => items.RemoveAll(i => i.Id == id) > 0, ct);

    /// <summary>Retires the list along with its space; the file is renamed, like the space's own.</summary>
    public async Task DeleteAsync(string slug, CancellationToken ct = default)
    {
        await _writeLock.WaitAsync(ct);
        try
        {
            if (File.Exists(PathOf(slug))) JsonFile.Retire(PathOf(slug));
            var lists = new Dictionary<string, IReadOnlyList<TodoItem>>(_lists, StringComparer.Ordinal);
            lists.Remove(slug);
            _lists = lists;
        }
        finally
        {
            _writeLock.Release();
        }
    }

    /// <param name="change">Edits the list in place; returns <c>false</c> to leave it untouched.</param>
    private async Task<IReadOnlyList<TodoItem>?> ChangeAsync(string slug, Func<List<TodoItem>, bool> change,
        CancellationToken ct)
    {
        await _writeLock.WaitAsync(ct);
        try
        {
            var items = Get(slug).ToList();
            if (!change(items)) return null;
            await JsonFile.WriteAsync(PathOf(slug), new TodoFile(items), FileJsonContext.Default.TodoFile, ct);
            _lists = new Dictionary<string, IReadOnlyList<TodoItem>>(_lists, StringComparer.Ordinal) { [slug] = items };
            return items;
        }
        finally
        {
            _writeLock.Release();
        }
    }

    private string PathOf(string slug) => Path.Combine(_dir, slug + ".json");
}
