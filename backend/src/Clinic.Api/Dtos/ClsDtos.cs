using System.ComponentModel.DataAnnotations;
using Clinic.Api.Models;

namespace Clinic.Api.Dtos;

// ---------- KTV cận lâm sàng ----------

/// <summary>Tra người bệnh tại phòng CLS: quét mã QR trên app (<c>Token</c>) hoặc nhập mã lịch hẹn (<c>Code</c>, LH…).</summary>
public record ClsLookupRequest(string? Token, string? Code);

/// <summary>Trả kết quả một chỉ định: kết quả tóm tắt (bắt buộc nếu chưa có file kết quả).</summary>
public record ClsCompleteRequest([MaxLength(1000, ErrorMessage = "Kết quả tóm tắt tối đa 1000 ký tự")] string? ResultNote);

/// <summary>Ghi nhận không thực hiện được chỉ định, bắt buộc có lý do (người bệnh từ chối, chống chỉ định…).</summary>
public record ClsSkipRequest([Required(ErrorMessage = "Nhập lý do không thực hiện"), MaxLength(300)] string Reason);

/// <summary>
/// Phiếu chỉ định của một người bệnh, nhìn từ phòng CLS: thông tin hành chính cần đối chiếu, chẩn đoán sơ bộ của bác sĩ,
/// các chỉ định THUỘC NHÓM PHÒNG của KTV (kèm file kết quả) và số chỉ định ở phòng khác còn chưa xong.
/// </summary>
public record ClsVisitDto(
    int VisitId, int QueueNumber, DateOnly Date, VisitStatus VisitStatus,
    int PatientId, string PatientCode, string PatientName, int? PatientAge, Gender? PatientGender, string? AllergyNote,
    string DoctorName, string? DoctorRoom, string SpecialtyName,
    string? ClsSlipNo, DateTime? ClsOrderedAt, string? Diagnosis,
    List<ClsOrderDto> Orders, List<ClsFileDto> Files, int OtherRoomsUnfinished);

/// <summary>Danh sách làm việc của phòng CLS: người bệnh còn chỉ định chưa xong, và người đã trả đủ kết quả trong ngày.</summary>
public record ClsWorklistDto(string Group, DateOnly Date, List<ClsVisitDto> Waiting, List<ClsVisitDto> Finished);
