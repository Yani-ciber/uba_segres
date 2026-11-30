using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Segres.Application.Machines;
using Segres.Application.Maintenance;
using Segres.Application.Dashboard;
using Segres.Application.Billing;
using Segres.Application.Calendar;
using Segres.Application.Inventory;
using Segres.Application.Security;
using Segres.Application.Operations;
using Segres.Api.Security;
using Segres.Infrastructure.SqlServer;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
builder.Services.AddControllersWithViews();
builder.Services.AddHealthChecks();
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme).AddCookie(options =>
{
    options.Cookie.Name = "SEGRES.Auth";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
    options.ExpireTimeSpan = TimeSpan.FromHours(8);
    options.SlidingExpiration = true;
    options.Events.OnRedirectToLogin = context => { context.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
    options.Events.OnRedirectToAccessDenied = context => { context.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
    options.Events.OnValidatePrincipal = async context =>
    {
        var idValue = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        var credentialVersion = context.Principal?.FindFirstValue("credential_version");
        if (!int.TryParse(idValue, out var userId) || string.IsNullOrEmpty(credentialVersion))
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }
        var db = context.HttpContext.RequestServices.GetRequiredService<SegresDbContext>();
        var currentVersion = await db.Usuarios.AsNoTracking()
            .Where(user => user.UsuarioId == userId && user.Activo && user.EliminadoUtc == null)
            .Select(user => user.RowVersion)
            .SingleOrDefaultAsync(context.HttpContext.RequestAborted);
        if (currentVersion is not { Length: > 0 } || !string.Equals(Convert.ToBase64String(currentVersion), credentialVersion, StringComparison.Ordinal))
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
    };
});
builder.Services.AddAuthorization(options =>
{
    options.FallbackPolicy = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build();
    foreach (var permission in PermissionCatalog.Codes)
        options.AddPolicy(permission, policy => policy.RequireAuthenticatedUser().AddRequirements(new PermissionRequirement(permission)));
});
builder.Services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = "SEGRES.Csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Strict;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
builder.Services.AddRateLimiter(options => options.AddPolicy("login", context =>
    RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 5,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        })));

var connectionString = builder.Configuration.GetConnectionString("SegresV2")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:SegresV2 para iniciar SEGRES.");
builder.Services.AddDbContext<SegresDbContext>(options => options.UseSqlServer(connectionString));
builder.Services.AddScoped<IMachineReader, MachineReader>();
builder.Services.AddScoped<IMaintenanceReader, MaintenanceReader>();
builder.Services.AddScoped<IMaintenanceImportReader, MaintenanceImportReader>();
builder.Services.AddScoped<IDashboardReader, DashboardReader>();
builder.Services.AddScoped<IAnalyticsReader, AnalyticsReader>();
builder.Services.AddScoped<IBillingReader, BillingReader>();
builder.Services.AddScoped<IInvoiceReader, InvoiceReader>();
builder.Services.AddScoped<ICalendarReader, CalendarReader>();
builder.Services.AddScoped<IInventoryReader, InventoryReader>();
builder.Services.AddScoped<IPieceProjectionReader, PieceProjectionReader>();
builder.Services.AddScoped<ICredentialService, CredentialService>();

var app = builder.Build();
app.UseExceptionHandler();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapHealthChecks("/health").AllowAnonymous();
if (app.Environment.IsDevelopment()) app.MapOpenApi().AllowAnonymous();
app.MapControllers();
app.Run();
