using Clinic.Api.Dtos;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers.Admin;

/// <summary>QT-01: Quản lý tài khoản nhân viên.</summary>
[ApiController]
[Route("api/admin/accounts")]
[Authorize(Roles = "Admin")]
public class AccountsController(StaffAccountService svc) : ControllerBase
{
    [HttpGet] public Task<List<StaffAccountDto>> List() => svc.List();
    [HttpPost] public Task<StaffAccountDto> Create(CreateStaffAccountRequest req) => svc.Create(req);
    [HttpPut("{id:int}")] public Task<StaffAccountDto> Update(int id, UpdateStaffAccountRequest req) => svc.Update(id, req);
    [HttpPost("{id:int}/lock")] public Task<StaffAccountDto> Lock(int id) => svc.SetActive(id, false);
    [HttpPost("{id:int}/unlock")] public Task<StaffAccountDto> Unlock(int id) => svc.SetActive(id, true);
}
