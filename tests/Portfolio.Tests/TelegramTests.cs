using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Portfolio.Api.Models;
using Portfolio.Api.Services;

namespace Portfolio.Tests;

public sealed class TelegramTests
{
    /// <summary>Stands in for api.telegram.org.</summary>
    private sealed class FakeTelegram : HttpMessageHandler
    {
        public readonly TaskCompletionSource<(string Url, string Body)> Received =
            new(TaskCreationOptions.RunContinuationsAsynchronously); // or the test would go on inside the notifier and block it

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Received.TrySetResult((request.RequestUri!.ToString(), await request.Content!.ReadAsStringAsync(ct)));
            return new HttpResponseMessage(HttpStatusCode.OK);
        }
    }

    [Fact]
    public async Task Contact_message_is_sent_to_telegram()
    {
        var telegram = new FakeTelegram();
        using var factory = new ApiFactory();
        using var app = factory.WithWebHostBuilder(b =>
        {
            b.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Telegram:BotToken"] = "123:test",
                ["Telegram:ChatId"] = "42",
            }));
            b.ConfigureServices(s => s.AddHttpClient(TelegramNotifier.ClientName).ConfigurePrimaryHttpMessageHandler(() => telegram));
        });

        var res = await app.CreateClient().PostAsJsonAsync("/api/contact",
            new ContactRequest("Anna", "anna@example.se", "Hej Oscar, vill du komma hit?", null));
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);

        var (url, body) = await telegram.Received.Task.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal("https://api.telegram.org/bot123:test/sendMessage", url);
        Assert.Contains("\"chat_id\":\"42\"", body);
        Assert.Contains("anna@example.se", body);
        Assert.Contains("vill du komma hit?", body);
    }
}
