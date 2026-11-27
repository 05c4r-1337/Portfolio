namespace Portfolio.Api.Models;

public sealed record PortfolioContent(
    Profile Profile,
    IReadOnlyList<Project> Projects,
    IReadOnlyList<SkillGroup> Skills,
    IReadOnlyList<TimelineEntry> Timeline);

public sealed record Profile(
    string Name,
    string Role,
    string Location,
    string Email,
    string Github,
    string Intro,
    IReadOnlyList<string> About);

public sealed record Project(
    string Id,
    string Title,
    string Kind,
    string Period,
    string Summary,
    IReadOnlyList<string> Tags,
    string? Url,
    bool Featured);

public sealed record SkillGroup(string Category, IReadOnlyList<string> Items);

public sealed record TimelineEntry(string When, string What, string Where);

/// <summary>Body of POST /api/contact. <c>Website</c> is a honeypot that real users never see.</summary>
public sealed record ContactRequest(string? Name, string? Email, string? Message, string? Website);
