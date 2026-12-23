using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Portfolio.Api.Data;
using Portfolio.Api.Models;
using Portfolio.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSingleton<ContentStore>();

// The default HttpClient logging prints the address, and Telegram's contains the bot token.
builder.Services.AddHttpClient(TelegramNotifier.ClientName, c => c.Timeout = TimeSpan.FromSeconds(15)).RemoveAllLoggers();
builder.Services.AddSingleton<TelegramNotifier>();
builder.Services.AddHostedService(s => s.GetRequiredService<TelegramNotifier>());

// Read when first used, not here: the tests replace the setting after this line has run.
builder.Services.AddDbContext<PortfolioDbContext>((services, o) => o.UseSqlite(
    services.GetRequiredService<IConfiguration>().GetConnectionString("Default")
    ?? $"Data Source={Path.Combine(builder.Environment.ContentRootPath, "App_Data", "portfolio.db")}"));

builder.Services.AddProblemDetails();
builder.Services.AddResponseCompression(o => o.EnableForHttps = true);

// Contact form: at most 5 posts per IP per 10 minutes.
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("contact", ctx => RateLimitPartition.GetFixedWindowLimiter(
        ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 5, Window = TimeSpan.FromMinutes(10) }));
});

// Behind nginx/Caddy the client IP arrives in X-Forwarded-For.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    o.KnownIPNetworks.Clear();
    o.KnownProxies.Clear();
});

var app = builder.Build();

// Create the SQLite file and schema on first run.
using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<PortfolioDbContext>();
    var file = new SqliteConnectionStringBuilder(db.Database.GetConnectionString()).DataSource;
    if (!string.IsNullOrEmpty(file) && Path.GetDirectoryName(Path.GetFullPath(file)) is { } dir)
        Directory.CreateDirectory(dir);
    db.Database.EnsureCreated();
}

app.UseForwardedHeaders();
app.UseExceptionHandler();
app.UseResponseCompression();
app.UseRateLimiter();

app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    // Vite fingerprints everything under /assets, so it can be cached forever.
    OnPrepareResponse = ctx =>
    {
        if (ctx.Context.Request.Path.StartsWithSegments("/assets"))
            ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
    },
});

var api = app.MapGroup("/api");

api.MapGet("/health", () => Results.Ok(new { status = "ok" }));

api.MapGet("/portfolio", (ContentStore content, string? lang) => Results.Ok(content.For(lang)));

api.MapGet("/projects", (ContentStore content, string? tag, string? lang) =>
{
    var projects = content.For(lang).Projects;
    return Results.Ok(string.IsNullOrWhiteSpace(tag)
        ? projects
        : projects.Where(p => p.Tags.Contains(tag, StringComparer.OrdinalIgnoreCase)).ToList());
});

api.MapGet("/projects/{id}", (ContentStore content, string id, string? lang) =>
    content.For(lang).Projects.FirstOrDefault(p => p.Id == id) is { } p ? Results.Ok(p) : Results.NotFound());

api.MapPost("/contact", async (ContactRequest req, string? lang, PortfolioDbContext db, TelegramNotifier telegram, HttpContext http, ILogger<Program> log) =>
{
    // Bots fill the hidden field; pretend it worked.
    if (!string.IsNullOrEmpty(req.Website))
        return Results.Accepted();

    var errors = ContactValidator.Validate(req, lang);
    if (errors.Count > 0)
        return Results.ValidationProblem(errors);

    var message = new ContactMessage
    {
        Name = req.Name!.Trim(),
        Email = req.Email!.Trim(),
        Message = req.Message!.Trim(),
        ReceivedAt = DateTimeOffset.UtcNow,
        RemoteIp = http.Connection.RemoteIpAddress?.ToString(),
    };
    db.Messages.Add(message);
    await db.SaveChangesAsync();
    telegram.Enqueue(message);
    log.LogInformation("Contact message from {Email}", req.Email);
    return Results.Accepted();
}).RequireRateLimiting("contact");

// Read messages: GET /api/messages with header X-Admin-Key. Disabled (404) unless Admin:ApiKey is set.
api.MapGet("/messages", async (HttpContext http, IConfiguration config, PortfolioDbContext db) =>
{
    var key = config["Admin:ApiKey"];
    if (string.IsNullOrEmpty(key))
        return Results.NotFound();
    var given = Encoding.UTF8.GetBytes(http.Request.Headers["X-Admin-Key"].ToString());
    if (!CryptographicOperations.FixedTimeEquals(given, Encoding.UTF8.GetBytes(key)))
        return Results.Unauthorized();

    var messages = await db.Messages.OrderByDescending(m => m.ReceivedAt).Take(200).ToListAsync();
    return Results.Ok(messages);
});

// Unknown /api routes are 404, not the SPA.
api.MapFallback(() => Results.NotFound());

app.MapFallbackToFile("index.html");

app.Run();

public static class ContactValidator
{
    public static Dictionary<string, string[]> Validate(ContactRequest req, string? lang = null)
    {
        var english = string.Equals(lang, "en", StringComparison.OrdinalIgnoreCase);
        var errors = new Dictionary<string, string[]>();
        var name = req.Name?.Trim() ?? "";
        var email = req.Email?.Trim() ?? "";
        var message = req.Message?.Trim() ?? "";

        if (name.Length is 0 or > 100)
            errors["name"] = [english ? "Enter your name (at most 100 characters)." : "Skriv ditt namn (högst 100 tecken)."];
        if (email.Length > 200 || !MailAddress.TryCreate(email, out var addr) || addr.Address != email
            || !email[(email.IndexOf('@') + 1)..].Contains('.'))
            errors["email"] = [english ? "Enter a valid email address." : "Ange en giltig e-postadress."];
        if (message.Length is < 10 or > 5000)
            errors["message"] = [english ? "The message must be between 10 and 5000 characters." : "Meddelandet ska vara mellan 10 och 5000 tecken."];
        return errors;
    }
}

public partial class Program;
