using System.Threading.Channels;
using Portfolio.Api.Data;

namespace Portfolio.Api.Services;

/// <summary>
/// Sends contact messages to Telegram in the background, so the visitor never waits for it
/// and a Telegram outage can't break the form. The message is already in the database by then.
/// Does nothing unless both Telegram:BotToken and Telegram:ChatId are set.
/// </summary>
public sealed class TelegramNotifier(IHttpClientFactory http, IConfiguration config, ILogger<TelegramNotifier> log)
    : BackgroundService
{
    public const string ClientName = "telegram";
    private const int MaxText = 3500; // Telegram allows 4096 characters, including our header
    private const int Attempts = 4;

    private readonly Channel<string> _queue = Channel.CreateBounded<string>(
        new BoundedChannelOptions(100) { FullMode = BoundedChannelFullMode.DropWrite });
    private readonly string? _token = config["Telegram:BotToken"];
    private readonly string? _chatId = config["Telegram:ChatId"];

    private bool Enabled => !string.IsNullOrWhiteSpace(_token) && !string.IsNullOrWhiteSpace(_chatId);

    public void Enqueue(ContactMessage m)
    {
        if (!Enabled)
            return;
        var text = m.Message.Length > MaxText ? m.Message[..MaxText] + "… (resten finns i databasen)" : m.Message;
        _queue.Writer.TryWrite($"Nytt meddelande från portföljen\n\nNamn: {m.Name}\nE-post: {m.Email}\n\n{text}");
    }

    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        if (!Enabled)
            log.LogWarning("Telegram is not configured; contact messages are only saved in the database");
        await foreach (var text in _queue.Reader.ReadAllAsync(stop))
            await SendAsync(text, stop);
    }

    private async Task SendAsync(string text, CancellationToken stop)
    {
        for (var attempt = 1; ; attempt++)
        {
            // Never log the URL or the exception itself: the address contains the token.
            string error;
            try
            {
                using var client = http.CreateClient(ClientName);
                using var res = await client.PostAsJsonAsync($"https://api.telegram.org/bot{_token}/sendMessage",
                    new { chat_id = _chatId, text, link_preview_options = new { is_disabled = true } }, stop);
                if (res.IsSuccessStatusCode)
                    return;
                error = $"HTTP {(int)res.StatusCode}";
            }
            catch (Exception ex) when (!stop.IsCancellationRequested)
            {
                error = ex.GetType().Name;
            }

            if (attempt == Attempts)
            {
                log.LogError("Gave up sending a contact message to Telegram: {Error}. It is still in the database", error);
                return;
            }
            log.LogWarning("Telegram attempt {Attempt} failed: {Error}", attempt, error);
            await Task.Delay(TimeSpan.FromSeconds(5 * attempt * attempt), stop);
        }
    }
}
