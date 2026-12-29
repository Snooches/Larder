using Larder.Api.Domain;
using Microsoft.EntityFrameworkCore;

namespace Larder.Api.Data;

public class LarderDbContext(DbContextOptions<LarderDbContext> options) : DbContext(options)
{
    public DbSet<Item> Items => Set<Item>();
    public DbSet<StockChange> StockChanges => Set<StockChange>();
    public DbSet<Location> Locations => Set<Location>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Unit> Units => Set<Unit>();
    public DbSet<Barcode> Barcodes => Set<Barcode>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Location>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(60).IsRequired();
            e.HasIndex(x => x.Name).IsUnique();
        });

        b.Entity<Category>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(60).IsRequired();
            e.Property(x => x.ColourHex).HasMaxLength(7).IsRequired();
            e.HasIndex(x => x.Name).IsUnique();
        });

        b.Entity<Unit>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(40).IsRequired();
            e.Property(x => x.Abbreviation).HasMaxLength(12).IsRequired();
            e.HasIndex(x => x.Name).IsUnique();
        });

        b.Entity<Item>(e =>
        {
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.Property(x => x.Notes).HasMaxLength(1000);

            // Categories, locations and units must not disappear while items still
            // point at them — the UI would lose its grouping. Force reassignment first.
            e.HasOne(x => x.Category).WithMany(c => c.Items)
                .HasForeignKey(x => x.CategoryId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Location).WithMany(l => l.Items)
                .HasForeignKey(x => x.LocationId).OnDelete(DeleteBehavior.Restrict);
            e.HasOne(x => x.Unit).WithMany(u => u.Items)
                .HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);

            // The main list filters on these two constantly.
            e.HasIndex(x => x.ArchivedAt);
            e.HasIndex(x => x.AddedOn);
        });

        b.Entity<StockChange>(e =>
        {
            e.Property(x => x.Note).HasMaxLength(500);

            // Deleting an item should take its history with it. Archiving is the
            // normal path; a real delete means "this was a mistake, erase it".
            e.HasOne(x => x.Item).WithMany(i => i.Changes)
                .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Cascade);

            e.HasIndex(x => new { x.ItemId, x.OccurredAt });
        });

        b.Entity<Barcode>(e =>
        {
            e.HasKey(x => x.Code);
            e.Property(x => x.Code).HasMaxLength(Barcode.MaxLength);
            e.HasOne(x => x.Item).WithMany(i => i.Barcodes)
                .HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Cascade);
        });

        SeedData.Apply(b);
    }
}
