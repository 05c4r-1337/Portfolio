using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Portfolio.Api.Data;
using Portfolio.Api.Models;

namespace Portfolio.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly string _db = Path.Combine(Path.GetTempPath(), $"portfolio-test-{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, c) => c.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["ConnectionStrings:Default"] = $"Data Source={_db}",
            ["Admin:ApiKey"] = "test-key",
        }));
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        File.Delete(_db);
    }
}

public sealed class ApiTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private readonly HttpClient _client = factory.CreateClient();

    [Fact]
    public async Task Portfolio_returns_profile_and_projects()
    {
        var content = await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio");
        Assert.NotNull(content);
        Assert.Equal("Oscar Johansson", content.Profile.Name);
        Assert.NotEmpty(content.Projects);
        Assert.All(content.Projects, p => Assert.False(string.IsNullOrWhiteSpace(p.Summary)));
        Assert.Equal(content.Projects.Count, content.Projects.Select(p => p.Id).Distinct().Count());
    }

    [Fact]
    public async Task Projects_can_be_filtered_by_tag()
    {
        var projects = await _client.GetFromJsonAsync<List<Project>>("/api/projects?tag=flutter");
        Assert.NotNull(projects);
        Assert.NotEmpty(projects);
        Assert.All(projects, p => Assert.Contains("Flutter", p.Tags));
    }

    [Fact]
    public async Task Unknown_project_is_404()
    {
        var res = await _client.GetAsync("/api/projects/finns-inte");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Unknown_api_route_is_404_not_index_html()
    {
        var res = await _client.GetAsync("/api/nope");
        Assert.Equal(HttpStatusCode.NotFound, res.StatusCode);
    }

    [Fact]
    public async Task Valid_contact_message_is_stored()
    {
        var res = await _client.PostAsJsonAsync("/api/contact",
            new ContactRequest("Rekryterare", "anna@example.se", "Hej Oscar, vi vill gärna prata!", null));
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PortfolioDbContext>();
        Assert.Contains(db.Messages, m => m.Email == "anna@example.se");
    }

    [Theory]
    [InlineData("", "anna@example.se", "Ett tillräckligt långt meddelande", "name")]
    [InlineData("Anna", "inte-en-adress", "Ett tillräckligt långt meddelande", "email")]
    [InlineData("Anna", "anna@example.se", "kort", "message")]
    public async Task Invalid_contact_message_is_rejected(string name, string email, string message, string field)
    {
        var res = await _client.PostAsJsonAsync("/api/contact", new ContactRequest(name, email, message, null));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        var body = await res.Content.ReadAsStringAsync();
        Assert.Contains($"\"{field}\"", body);
    }

    [Fact]
    public async Task Honeypot_is_accepted_but_not_stored()
    {
        var res = await _client.PostAsJsonAsync("/api/contact",
            new ContactRequest("Bot", "bot@spam.example", "Köp billiga klockor nu!!!", "http://spam"));
        Assert.Equal(HttpStatusCode.Accepted, res.StatusCode);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PortfolioDbContext>();
        Assert.DoesNotContain(db.Messages, m => m.Email == "bot@spam.example");
    }

    [Fact]
    public async Task Messages_require_admin_key()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await _client.GetAsync("/api/messages")).StatusCode);

        var req = new HttpRequestMessage(HttpMethod.Get, "/api/messages");
        req.Headers.Add("X-Admin-Key", "test-key");
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(req)).StatusCode);
    }
}
