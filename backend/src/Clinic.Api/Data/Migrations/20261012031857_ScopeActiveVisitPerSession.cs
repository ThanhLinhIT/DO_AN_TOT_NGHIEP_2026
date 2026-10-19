using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Clinic.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ScopeActiveVisitPerSession : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_Visits_Doctor_Active",
                table: "Visits");

            migrationBuilder.CreateIndex(
                name: "UX_Visits_Doctor_Active",
                table: "Visits",
                columns: new[] { "DoctorId", "Date", "Session" },
                unique: true,
                filter: "[Status] IN (2, 3)");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_Visits_Doctor_Active",
                table: "Visits");

            migrationBuilder.CreateIndex(
                name: "UX_Visits_Doctor_Active",
                table: "Visits",
                column: "DoctorId",
                unique: true,
                filter: "[Status] IN (2, 3)");
        }
    }
}
