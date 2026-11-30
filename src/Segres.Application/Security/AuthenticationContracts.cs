namespace Segres.Application.Security;

public sealed record AuthenticatedUser(int Id, string Username, string DisplayName, string RoleCode, string RoleName, bool MustChangePassword, string[] Permissions, string CredentialVersion = "");

public interface ICredentialService
{
    Task<AuthenticatedUser?> SignInAsync(string username, string password, CancellationToken cancellationToken);
}
