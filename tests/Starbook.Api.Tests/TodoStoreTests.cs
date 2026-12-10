namespace Starbook.Api.Tests;

public sealed class TodoStoreTests : IDisposable
{
    private readonly string _dataPath = Path.Combine(Path.GetTempPath(), "starbook-tests", Guid.NewGuid().ToString("N"));
    private readonly FixedClock _clock = new(new DateTimeOffset(2026, 12, 10, 9, 0, 0, TimeSpan.Zero));

    public void Dispose()
    {
        if (Directory.Exists(_dataPath)) Directory.Delete(_dataPath, recursive: true);
    }

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    private Task<TodoStore> Open() => TodoStore.OpenAsync(_dataPath, _clock, Ct);

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    [Fact]
    public async Task A_space_without_a_file_has_an_empty_list()
    {
        var store = await Open();

        Assert.Empty(store.Get("personal"));
    }

    [Fact]
    public async Task Added_items_keep_their_order_and_creation_time_and_survive_a_reopen()
    {
        var store = await Open();

        await store.AddAsync("personal", "First", urgent: false, Ct);
        _clock.Now = _clock.Now.AddHours(1);
        await store.AddAsync("personal", "Second", urgent: true, Ct);

        var items = (await Open()).Get("personal");
        Assert.Equal(["First", "Second"], items.Select(i => i.Text));
        Assert.Equal(_clock.Now.AddHours(-1), items[0].CreatedAt);
        Assert.True(items[1].Urgent);
        Assert.All(items, i => Assert.Null(i.DoneAt));
        Assert.Empty(Directory.GetFiles(Path.Combine(_dataPath, "todos"), "*.tmp"));
    }

    [Fact]
    public async Task Lists_are_per_space()
    {
        var store = await Open();

        await store.AddAsync("personal", "Mine", urgent: false, Ct);

        Assert.Empty(store.Get("work"));
    }

    [Fact]
    public async Task Done_records_when_and_undoing_clears_it()
    {
        var store = await Open();
        var id = (await store.AddAsync("personal", "Task", urgent: false, Ct))[0].Id;

        var done = (await store.UpdateAsync("personal", id, new TodoPatch(null, null, Done: true), Ct))!;
        Assert.Equal(_clock.Now, done[0].DoneAt);

        // Ticking it again keeps the original time.
        _clock.Now = _clock.Now.AddDays(1);
        var again = (await store.UpdateAsync("personal", id, new TodoPatch(null, null, Done: true), Ct))!;
        Assert.Equal(_clock.Now.AddDays(-1), again[0].DoneAt);

        var undone = (await store.UpdateAsync("personal", id, new TodoPatch(null, null, Done: false), Ct))!;
        Assert.Null(undone[0].DoneAt);
    }

    [Fact]
    public async Task A_patch_changes_only_the_fields_it_carries()
    {
        var store = await Open();
        var id = (await store.AddAsync("personal", "Task", urgent: true, Ct))[0].Id;

        var items = (await store.UpdateAsync("personal", id, new TodoPatch("Renamed", null, null), Ct))!;

        Assert.Equal("Renamed", items[0].Text);
        Assert.True(items[0].Urgent);
    }

    [Fact]
    public async Task Unknown_ids_are_reported_and_change_nothing()
    {
        var store = await Open();
        await store.AddAsync("personal", "Task", urgent: false, Ct);

        Assert.Null(await store.UpdateAsync("personal", "d_missing", new TodoPatch("X", null, null), Ct));
        Assert.Null(await store.RemoveAsync("personal", "d_missing", Ct));
        Assert.Equal("Task", Assert.Single(store.Get("personal")).Text);
    }

    [Fact]
    public async Task Remove_deletes_the_item()
    {
        var store = await Open();
        var id = (await store.AddAsync("personal", "Task", urgent: false, Ct))[0].Id;

        Assert.Empty((await store.RemoveAsync("personal", id, Ct))!);
        Assert.Empty((await Open()).Get("personal"));
    }

    [Fact]
    public async Task Deleting_a_space_renames_its_file()
    {
        var store = await Open();
        await store.AddAsync("personal", "Task", urgent: false, Ct);

        await store.DeleteAsync("personal", Ct);

        Assert.Empty(store.Get("personal"));
        var dir = Path.Combine(_dataPath, "todos");
        Assert.False(File.Exists(Path.Combine(dir, "personal.json")));
        Assert.Single(Directory.GetFiles(dir, "personal.json.deleted-*"));
    }

    [Theory]
    [InlineData("  Call   the\nbank ", "Call the bank")]
    [InlineData("", null)]
    [InlineData("   ", null)]
    [InlineData(null, null)]
    public void Text_is_trimmed_to_one_line(string? input, string? expected) =>
        Assert.Equal(expected, TodoStore.CleanText(input));

    [Fact]
    public void Text_has_a_maximum_length()
    {
        Assert.NotNull(TodoStore.CleanText(new string('x', TodoStore.MaxTextLength)));
        Assert.Null(TodoStore.CleanText(new string('x', TodoStore.MaxTextLength + 1)));
    }
}
