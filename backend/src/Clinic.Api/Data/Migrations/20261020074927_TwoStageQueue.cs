using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Clinic.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class TwoStageQueue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_Visits_Doctor_Date_Session_No",
                table: "Visits");

            migrationBuilder.AddColumn<bool>(
                name: "ArrivedLate",
                table: "Visits",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "BookingNo",
                table: "Appointments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpectedAt",
                table: "Appointments",
                type: "datetime2",
                nullable: false,
                defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

            // Lịch hẹn cũ: đánh số theo thứ tự đặt trong từng chuyên khoa-ngày-buổi; giờ dự kiến tính với 1 bác sĩ,
            // khám TB 10 phút, giờ bắt đầu buổi mặc định (07:30 / 13:30). Lượt khám cũ giữ số đã cấp.
            migrationBuilder.Sql(@"
WITH n AS (
    SELECT Id, ROW_NUMBER() OVER (PARTITION BY SpecialtyId, [Date], [Session] ORDER BY CreatedAt, Id) AS No
    FROM Appointments)
UPDATE a SET
    BookingNo = n.No,
    ExpectedAt = DATEADD(MINUTE, (n.No - 1) * 10 + CASE a.[Session] WHEN 1 THEN 450 ELSE 810 END, CAST(a.[Date] AS datetime2))
FROM Appointments a JOIN n ON n.Id = a.Id;");

            migrationBuilder.CreateIndex(
                name: "UX_Appointments_Slot_BookingNo",
                table: "Appointments",
                columns: new[] { "SpecialtyId", "Date", "Session", "BookingNo" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_Appointments_Slot_BookingNo",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "ArrivedLate",
                table: "Visits");

            migrationBuilder.DropColumn(
                name: "BookingNo",
                table: "Appointments");

            migrationBuilder.DropColumn(
                name: "ExpectedAt",
                table: "Appointments");

            migrationBuilder.CreateIndex(
                name: "UX_Visits_Doctor_Date_Session_No",
                table: "Visits",
                columns: new[] { "DoctorId", "Date", "Session", "QueueNumber" },
                unique: true);
        }
    }
}
