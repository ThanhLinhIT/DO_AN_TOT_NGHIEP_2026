using Clinic.Api.Dtos;
using Clinic.Api.Services;
using Clinic.Api.Services.Admin;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Clinic.Api.Controllers.Admin;

/// <summary>QT-02: Chuyên khoa.</summary>
[ApiController]
[Route("api/admin/specialties")]
[Authorize(Roles = "Admin")]
public class SpecialtiesController(MasterDataService svc) : ControllerBase
{
    [HttpGet] public Task<List<SpecialtyDto>> List() => svc.Specialties();
    [HttpPost] public Task<SpecialtyDto> Create(SaveSpecialtyRequest req) => svc.CreateSpecialty(req);
    [HttpPut("{id:int}")] public Task<SpecialtyDto> Update(int id, SaveSpecialtyRequest req) => svc.UpdateSpecialty(id, req);
}

/// <summary>QT-02: Bác sĩ.</summary>
[ApiController]
[Route("api/admin/doctors")]
[Authorize(Roles = "Admin")]
public class DoctorsController(MasterDataService svc) : ControllerBase
{
    [HttpGet] public Task<List<DoctorDto>> List([FromQuery] int? specialtyId) => svc.Doctors(specialtyId);
    [HttpPost] public Task<DoctorDto> Create(SaveDoctorRequest req) => svc.CreateDoctor(req);
    [HttpPut("{id:int}")] public Task<DoctorDto> Update(int id, SaveDoctorRequest req) => svc.UpdateDoctor(id, req);
}

/// <summary>Danh mục dịch vụ cận lâm sàng.</summary>
[ApiController]
[Route("api/admin/cls-services")]
[Authorize(Roles = "Admin")]
public class ClsServicesController(MasterDataService svc) : ControllerBase
{
    [HttpGet] public Task<List<ClsServiceDto>> List() => svc.ClsServices();
    [HttpPost] public Task<ClsServiceDto> Create(SaveClsServiceRequest req) => svc.CreateClsService(req);
    [HttpPut("{id:int}")] public Task<ClsServiceDto> Update(int id, SaveClsServiceRequest req) => svc.UpdateClsService(id, req);
}

/// <summary>QT-02: Cấu hình hệ thống (ngưỡng sắp đến lượt, số lần vắng mặt, hạn đính kèm…).</summary>
[ApiController]
[Route("api/admin/settings")]
[Authorize(Roles = "Admin")]
public class SettingsController(SettingsService svc) : ControllerBase
{
    [HttpGet] public Task<Dictionary<string, string>> Get() => svc.GetAll();
    [HttpPut] public Task<Dictionary<string, string>> Update(Dictionary<string, string> values) => svc.Update(values);
}
