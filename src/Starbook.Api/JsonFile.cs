using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace Starbook.Api;

/// <summary>Reads and writes the JSON files under <c>data/</c>.</summary>
internal static class JsonFile
{
    public static async Task<T?> ReadAsync<T>(string path, JsonTypeInfo<T> type, CancellationToken ct)
    {
        await using var stream = File.OpenRead(path);
        return await JsonSerializer.DeserializeAsync(stream, type, ct);
    }

    /// <summary>Write to a temp file in the same folder, then rename over the target: never a half-written file.</summary>
    public static async Task WriteAsync<T>(string path, T value, JsonTypeInfo<T> type, CancellationToken ct)
    {
        var temp = $"{path}.{Guid.NewGuid():N}.tmp";
        try
        {
            await using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None,
                             4096, FileOptions.WriteThrough))
            {
                await JsonSerializer.SerializeAsync(stream, value, type, ct);
            }
            File.Move(temp, path, overwrite: true);
        }
        catch
        {
            File.Delete(temp);
            throw;
        }
    }

    /// <summary>Renamed, not deleted, so a mistaken delete can be undone by renaming it back.</summary>
    public static void Retire(string path) => File.Move(path, $"{path}.deleted-{DateTime.UtcNow:yyyyMMddHHmmss}");
}
