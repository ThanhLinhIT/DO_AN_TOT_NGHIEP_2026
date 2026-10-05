using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Clinic.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class PerformanceIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(
                name: "IX_ExamRecords_RecheckDue",
                table: "ExamRecords",
                column: "RecheckDate",
                filter: "[RecheckDate] IS NOT NULL AND [RecheckReminded] = 0");

            migrationBuilder.CreateIndex(
                name: "IX_Appointments_Status_Date",
                table: "Appointments",
                columns: new[] { "Status", "Date", "Session" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ExamRecords_RecheckDue",
                table: "ExamRecords");

            migrationBuilder.DropIndex(
                name: "IX_Appointments_Status_Date",
                table: "Appointments");
        }
    }
}
