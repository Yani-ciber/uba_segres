using Microsoft.EntityFrameworkCore;
using Segres.Application.Dashboard;
using Segres.Application.Operations;
using Segres.Application.Billing;
using Segres.Application.Calendar;
using Segres.Application.Inventory;
using Segres.Application.Machines;
using Segres.Application.Maintenance;
using Segres.Infrastructure.SqlServer;
using Xunit;

namespace Segres.IntegrationTests;

public sealed class MachineReaderSqlTests
{
    private static DbContextOptions<SegresDbContext> CreateOptions()
    {
        var connection = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder
        {
            DataSource = "localhost",
            InitialCatalog = "UBA_SEGRES_V2",
            IntegratedSecurity = true,
            TrustServerCertificate = true,
            ConnectTimeout = 5
        }.ConnectionString;
        return new DbContextOptionsBuilder<SegresDbContext>().UseSqlServer(connection).Options;
    }

    [Fact]
    public async Task Search_returns_real_legacy_machine_by_name()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var result = await new MachineReader(db).SearchAsync("DC1", 1, 10, CancellationToken.None);

        Assert.Equal(1, result.Total);
        var machine = Assert.Single(result.Items);
        Assert.Equal("DC1", machine.Name);
        Assert.Equal("MX6100", machine.Model);
        Assert.Equal("Sin sede", machine.Site);
    }

    [Fact]
    public async Task Search_uses_stable_server_pagination()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var reader = new MachineReader(db);
        var first = await reader.SearchAsync(null, 1, 5, CancellationToken.None);
        var second = await reader.SearchAsync(null, 2, 5, CancellationToken.None);

        Assert.Equal(8, first.Total);
        Assert.Equal(8, second.Total);
        Assert.Equal(5, first.Items.Count);
        Assert.Equal(3, second.Items.Count);
        Assert.Empty(first.Items.Select(x => x.Id).Intersect(second.Items.Select(x => x.Id)));
    }

    [Fact]
    public async Task Duplicate_machine_code_is_rejected_without_writing()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var before = await db.Maquinas.CountAsync();
        var existingCode = await db.Maquinas.Select(x => x.Codigo).FirstAsync();
        var result = await new MachineReader(db).CreateAsync(
            new CreateMachineCommand(existingCode, "Equipo duplicado", null, null, null, null, null, false),
            1, CancellationToken.None);

        Assert.Null(result);
        Assert.Equal(before, await db.Maquinas.CountAsync());
    }

    [Fact]
    public async Task Dashboard_summary_uses_reconciled_counts_and_costs()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var summary = await new DashboardReader(db).GetSummaryAsync(CancellationToken.None);

        Assert.Equal(8, summary.Machines);
        Assert.Equal(1388, summary.Maintenances);
        Assert.Equal(473, summary.SpareParts);
        Assert.Equal(7409.01m, summary.MaintenanceCost);
        Assert.False(summary.InventoryBalancesLoaded);
    }

    [Fact]
    public async Task Analytics_reader_returns_monthly_hourly_and_billing_series()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var analytics = await new AnalyticsReader(db).GetMaintenanceAsync(2026, CancellationToken.None);

        Assert.Equal(2026, analytics.Year);
        Assert.Contains(2026, analytics.Years);
        Assert.Equal(12, analytics.Monthly.Count);
        Assert.Equal(24, analytics.ByHour.Count);
        Assert.Equal(analytics.Kpis.Maintenances, analytics.Monthly.Sum(x => x.Corrective + x.Preventive + x.Other));
        Assert.Equal(analytics.Kpis.InvoiceSubtotal, analytics.Monthly.Sum(x => x.InvoiceTotal));
    }

    [Fact]
    public async Task Piece_projections_recalculate_life_from_migrated_change_history()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var result = await new PieceProjectionReader(db).SearchAsync(null, null, null, 1, 5, CancellationToken.None);

        Assert.True(result.Total > 0);
        Assert.Equal(result.Total, result.Summary.Total);
        Assert.InRange(result.Items.Count, 0, 5);
        Assert.All(result.Items, item =>
        {
            Assert.False(string.IsNullOrWhiteSpace(item.Machine));
            Assert.False(string.IsNullOrWhiteSpace(item.Code));
        });
    }

    [Fact]
    public async Task Maintenance_history_is_server_paginated_and_keeps_optional_types()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var result = await new MaintenanceReader(db).SearchAsync(null, null, null, 1, 20, CancellationToken.None);

        Assert.Equal(1388, result.Total);
        Assert.Equal(20, result.Items.Count);
        Assert.All(result.Items, item => Assert.False(string.IsNullOrWhiteSpace(item.Machine)));
    }

    [Fact]
    public async Task Maintenance_form_options_are_read_from_migrated_catalogs()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var options = await new MaintenanceReader(db).GetFormOptionsAsync(CancellationToken.None);

        Assert.Equal(8, options.Machines.Count);
        Assert.Equal(3, options.Types.Count);
        Assert.Equal(3, options.Severities.Count);
        Assert.Contains(options.Machines, item => item.Name == "DC1");
    }

    [Fact]
    public async Task Invalid_maintenance_references_are_rejected_without_writing()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var before = await db.OrdenesMantenimiento.CountAsync();
        var result = await new MaintenanceReader(db).CreateAsync(
            new CreateMaintenanceCommand(-1, -1, -1, "Prueba inválida", null, null, null), 1, CancellationToken.None);

        Assert.Null(result);
        Assert.Equal(before, await db.OrdenesMantenimiento.CountAsync());
    }

    [Fact]
    public async Task Billing_reader_returns_usd_costs_and_historical_breakdown()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var reader = new BillingReader(db);
        var page = await reader.SearchAsync(null, 1, 10, CancellationToken.None);
        var detail = await reader.GetDetailAsync(page.Items[0].Id, CancellationToken.None);

        Assert.Equal(574, page.Total);
        Assert.Equal("USD", Assert.IsType<string>(page.Items[0].Currency));
        Assert.NotNull(detail);
        Assert.NotEmpty(detail.Lines);
    }

    [Fact]
    public async Task Invoice_reader_matches_legacy_snapshot_and_keeps_credit_adjustments()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var reader = new InvoiceReader(db);
        var page = await reader.SearchAsync(null, null, null, 1, 20, CancellationToken.None);
        var credits = await db.FacturasServicio.CountAsync(x => x.MontoUsd < 0);

        Assert.Equal(270, page.Total);
        Assert.Equal(36495.42m, page.Summary.Subtotal);
        Assert.Equal(18m, decimal.Round(page.Summary.Tax / page.Summary.Subtotal * 100m, 0));
        Assert.Equal("USD", page.Summary.Currency);
        Assert.Equal(1, credits);
    }

    [Fact]
    public async Task Calendar_returns_events_for_a_selected_machine_and_month()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var sample = await db.OrdenesMantenimiento.Where(x => x.FechaSolicitud != null)
            .OrderByDescending(x => x.FechaSolicitud).Select(x => new { Date = x.FechaSolicitud!.Value, x.MaquinaId }).FirstAsync();
        var machineName = await db.Maquinas.Where(x => x.MaquinaId == sample.MaquinaId).Select(x => x.Nombre).SingleAsync();
        var events = await new CalendarReader(db).GetMonthAsync(sample.Date.Year, sample.Date.Month, sample.MaquinaId, null, CancellationToken.None);

        Assert.NotEmpty(events);
        Assert.All(events, item => Assert.Equal(machineName, item.Machine));
        Assert.All(events, item => Assert.Equal(sample.Date.Month, item.Date.Month));
    }

    [Fact]
    public async Task Calendar_returns_all_events_for_the_year_view()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var sample = await db.OrdenesMantenimiento.Where(x => x.FechaSolicitud != null)
            .OrderByDescending(x => x.FechaSolicitud).Select(x => x.FechaSolicitud!.Value).FirstAsync();
        var events = await new CalendarReader(db).GetYearAsync(sample.Year, null, null, CancellationToken.None);

        Assert.NotEmpty(events);
        Assert.All(events, item => Assert.Equal(sample.Year, item.Date.Year));
        Assert.Contains(events, item => item.Date.Date == sample.Date);
    }

    [Fact]
    public async Task Inventory_catalog_returns_migrated_parts_and_reports_missing_balances()
    {
        await using var db = new SegresDbContext(CreateOptions());
        var page = await new InventoryReader(db).SearchAsync(null, 1, 20, CancellationToken.None);

        Assert.Equal(473, page.Total);
        Assert.Equal(20, page.Items.Count);
        Assert.All(page.Items, item => Assert.Equal("USD", item.Currency));
        Assert.False(page.BalancesAvailable);
    }
}
