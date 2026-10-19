using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

/// <summary>Tình trạng nhận đặt lịch của một buổi (UI-01).</summary>
public enum SlotAvailability { Open, Full, NoShift, Past }

/// <param name="Time">Khung giờ của buổi theo cấu hình, ví dụ "07:30 – 11:30".</param>
public record SlotDto(DateOnly Date, Session Session, SlotAvailability Status, int? MaxBookings, int Booked, int Remaining, string Time);

public record BookRequest([Required] int SpecialtyId, [Required] DateOnly Date, [Required] Session Session);

public record AppointmentDto(
    int Id, string Code, int SpecialtyId, string SpecialtyName, DateOnly Date, Session Session, string SessionTime,
    AppointmentStatus Status, string? QrToken, DateTime CreatedAt, DateTime? CheckedInAt,
    /// <summary>Có sau khi check-in: số thứ tự và bác sĩ được phân.</summary>
    int? VisitId, int? QueueNumber, string? DoctorName, VisitStatus? VisitStatus);
