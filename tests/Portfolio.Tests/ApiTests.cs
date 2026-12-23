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
    public async Task Portfolio_is_available_in_english_and_falls_back_to_swedish()
    {
        var sv = await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio");
        var en = await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio?lang=en");
        var unknown = await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio?lang=xx");

        Assert.StartsWith("I build", en!.Profile.Intro);
        Assert.StartsWith("Jag bygger", sv!.Profile.Intro);
        Assert.Equal(sv.Profile.Intro, unknown!.Profile.Intro);
    }

    // Catches adding a project or changing a link in one file and forgetting the other.
    [Fact]
    public async Task Both_languages_have_the_same_structure()
    {
        var sv = (await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio?lang=sv"))!;
        var en = (await _client.GetFromJsonAsync<PortfolioContent>("/api/portfolio?lang=en"))!;

        Assert.Equal(sv.Projects.Select(p => (p.Id, p.Url, p.Featured, p.Tags.Count)),
            en.Projects.Select(p => (p.Id, p.Url, p.Featured, p.Tags.Count)));
        Assert.Equal(sv.Skills.Select(s => s.Items.Count), en.Skills.Select(s => s.Items.Count));
        Assert.Equal(sv.Timeline.Select(t => t.When), en.Timeline.Select(t => t.When));
        Assert.Equal(sv.Profile.About.Count, en.Profile.About.Count);
        Assert.Equal((sv.Profile.Name, sv.Profile.Email, sv.Profile.Github), (en.Profile.Name, en.Profile.Email, en.Profile.Github));
    }

    [Fact]
    public async Task Contact_errors_follow_the_language()
    {
        using var own = new ApiFactory(); // the shared one is at its rate limit with the other contact tests
        var res = await own.CreateClient().PostAsJsonAsync("/api/contact?lang=en", new ContactRequest("", "anna@example.se", "A long enough message", null));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
        Assert.Contains("Enter your name", await res.Content.ReadAsStringAsync());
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
