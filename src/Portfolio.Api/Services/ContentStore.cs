using System.Text.Json;
using Portfolio.Api.Models;

namespace Portfolio.Api.Services;

/// <summary>
/// Loads Content/portfolio.json once and reloads it when the file changes,
/// so the site text can be edited without restarting the server.
/// </summary>
public sealed class ContentStore : IDisposable
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        ReadCommentHandling = JsonCommentHandling.Skip,
        AllowTrailingCommas = true,
    };

    private readonly string _path;
    private readonly ILogger<ContentStore> _log;
    private readonly FileSystemWatcher? _watcher;
    private volatile PortfolioContent _content;

    public ContentStore(IWebHostEnvironment env, ILogger<ContentStore> log)
    {
        _log = log;
        _path = Path.Combine(env.ContentRootPath, "Content", "portfolio.json");
        _content = Load(_path);

        try
        {
            _watcher = new FileSystemWatcher(Path.GetDirectoryName(_path)!, Path.GetFileName(_path))
            {
                NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size,
                EnableRaisingEvents = true,
            };
            _watcher.Changed += (_, _) => Reload();
        }
        catch (Exception ex)
        {
            _log.LogWarning(ex, "Could not watch {Path}; edits need a restart", _path);
        }
    }

    public PortfolioContent Current => _content;

    private void Reload()
    {
        try
        {
            Thread.Sleep(50); // editors write in several steps
            _content = Load(_path);
            _log.LogInformation("Reloaded {Path}", _path);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Kept previous content; {Path} is invalid", _path);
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
