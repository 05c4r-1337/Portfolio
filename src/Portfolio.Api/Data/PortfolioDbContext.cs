using Microsoft.EntityFrameworkCore;

namespace Portfolio.Api.Data;

public sealed class ContactMessage
{
    public int Id { get; set; }
    public required string Name { get; set; }
    public required string Email { get; set; }
    public required string Message { get; set; }
    public DateTimeOffset ReceivedAt { get; set; }
    public string? RemoteIp { get; set; }
}

public sealed class PortfolioDbContext(DbContextOptions<PortfolioDbContext> options) : DbContext(options)
{
    public DbSet<ContactMessage> Messages => Set<ContactMessage>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        var m = b.Entity<ContactMessage>();
        m.Property(x => x.Name).HasMaxLength(100);
        m.Property(x => x.Email).HasMaxLength(200);
        m.Property(x => x.Message).HasMaxLength(5000);
        // SQLite can't order by DateTimeOffset natively; store as unix ms.
        m.Property(x => x.ReceivedAt).HasConversion(v => v.ToUnixTimeMilliseconds(), v => DateTimeOffset.FromUnixTimeMilliseconds(v));
        m.HasIndex(x => x.ReceivedAt);
    }
}
