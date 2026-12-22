using System.Collections.Concurrent;
using System.Text.Json;
using Portfolio.Api.Models;

namespace Portfolio.Api.Services;

/// <summary>
/// Loads the content files, one per language, and reloads a file when it changes,
/// so the site text can be edited without restarting the server.
/// </summary>
public sealed class ContentStore : IDisposable
{
    public const string DefaultLanguage = "sv";

    private static readonly Dictionary<string, string> Files = new(StringComparer.OrdinalIgnoreCase)
    {
        [DefaultLanguage] = "portfolio.json",
        ["en"] = "portfolio.en.json",
    };

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly string _dir;
    private readonly ILogger<ContentStore> _log;
    private readonly FileSystemWatcher? _watcher;
    private readonly ConcurrentDictionary<string, PortfolioContent> _content = new(StringComparer.OrdinalIgnoreCase);

    public ContentStore(IWebHostEnvironment env, ILogger<ContentStore> log)
    {
        _log = log;
        _dir = Path.Combine(env.ContentRootPath, "Content");
        foreach (var (language, file) in Files)
            _content[language] = Load(Path.Combine(_dir, file));

        try
        {
            _watcher = new FileSystemWatcher(_dir, "portfolio*.json")
            {
                NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size,
                EnableRaisingEvents = true,
            };
            _watcher.Changed += (_, e) => Reload(e.FullPath);
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Could not watch {Path}; edits need a restart", _dir);
        }
    }

    /// <summary>Content in the given language, or in Swedish if it is missing or unknown.</summary>
    public PortfolioContent For(string? language) =>
        language is not null && _content.TryGetValue(language, out var content) ? content : _content[DefaultLanguage];

    private void Reload(string path)
    {
        var language = Files.FirstOrDefault(f => f.Value == Path.GetFileName(path)).Key;
        if (language is null)
            return;
        try
        {
            Thread.Sleep(50); // editors write in several steps
            _content[language] = Load(path);
            _log.LogInformation("Reloaded {Path}", path);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Kept previous content; {Path} is invalid", path);
        }
    }

    private static PortfolioContent Load(string path)
    {
        using var stream = File.OpenRead(path);
        return JsonSerializer.Deserialize<PortfolioContent>(stream, Json)
               ?? throw new InvalidDataException($"{path} is empty");
    }

    public void Dispose() => _watcher?.Dispose();
}
