using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Clinic.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class ClsTechnician : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ClsGroup",
                table: "Users",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CompletedAt",
                table: "ClsOrders",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "PerformedByUserId",
                table: "ClsOrders",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ResultNote",
                table: "ClsOrders",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "StartedAt",
                table: "ClsOrders",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "Status",
                table: "ClsOrders",
                type: "int",
                nullable: false,
                defaultValue: 1); // Chờ thực hiện

            migrationBuilder.AddColumn<int>(
                name: "ClsOrderId",
                table: "ClsFiles",
                type: "int",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ClsOrders_PerformedByUserId",
                table: "ClsOrders",
                column: "PerformedByUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ClsOrders_Worklist",
                table: "ClsOrders",
                columns: new[] { "Status", "OrderedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ClsFiles_ClsOrderId",
                table: "ClsFiles",
                column: "ClsOrderId");

            migrationBuilder.AddForeignKey(
                name: "FK_ClsFiles_ClsOrders_ClsOrderId",
                table: "ClsFiles",
                column: "ClsOrderId",
                principalTable: "ClsOrders",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_ClsOrders_Users_PerformedByUserId",
                table: "ClsOrders",
                column: "PerformedByUserId",
                principalTable: "Users",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            // Dữ liệu trước khi có KTV: chỉ định của lượt đã quay lại từ CLS hoặc đã hoàn tất coi như đã có kết quả
            migrationBuilder.Sql(@"
UPDATE o SET o.Status = 3, o.CompletedAt = COALESCE(v.CompletedAt, o.OrderedAt)
FROM ClsOrders o JOIN Visits v ON v.Id = o.VisitId
WHERE v.ReturnedFromCls = 1 OR v.Status = 5;");
            // Bỏ hạn bổ sung kết quả CLS: KTV bổ sung lúc nào cũng được
            migrationBuilder.Sql("DELETE FROM SystemSettings WHERE [Key] = 'ClsAttachDays';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_ClsFiles_ClsOrders_ClsOrderId",
                table: "ClsFiles");

            migrationBuilder.DropForeignKey(
                name: "FK_ClsOrders_Users_PerformedByUserId",
                table: "ClsOrders");

            migrationBuilder.DropIndex(
                name: "IX_ClsOrders_PerformedByUserId",
                table: "ClsOrders");

            migrationBuilder.DropIndex(
                name: "IX_ClsOrders_Worklist",
                table: "ClsOrders");

            migrationBuilder.DropIndex(
                name: "IX_ClsFiles_ClsOrderId",
                table: "ClsFiles");

            migrationBuilder.DropColumn(
                name: "ClsGroup",
                table: "Users");

            migrationBuilder.DropColumn(
                name: "CompletedAt",
                table: "ClsOrders");

            migrationBuilder.DropColumn(
                name: "PerformedByUserId",
                table: "ClsOrders");

            migrationBuilder.DropColumn(
                name: "ResultNote",
                table: "ClsOrders");

            migrationBuilder.DropColumn(
                name: "StartedAt",
                table: "ClsOrders");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "ClsOrders");

            migrationBuilder.DropColumn(
                name: "ClsOrderId",
                table: "ClsFiles");
        }
    }
}
