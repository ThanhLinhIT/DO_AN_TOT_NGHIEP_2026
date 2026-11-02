using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>
/// Đọc/ghi tham số vận hành (QT-02). Service là Scoped: bảng cấu hình (vài dòng) được đọc một lần cho mỗi request
/// rồi dùng lại cho mọi khóa — một thao tác hàng đợi cần 3–4 khóa. Request sau đọc lại từ DB nên đổi cấu hình
/// vẫn áp dụng ngay (FR-QT-04/05).
/// </summary>
public class SettingsService(ClinicDbContext db)
{
    private Dictionary<string, string>? _values;

    public async Task<int> GetInt(string key)
    {
        var values = await Load();
        var raw = values.GetValueOrDefault(key) ?? "0";
        return int.TryParse(raw, out var v) ? v : 0;
    }

    public Task<int> NearTurnThreshold() => GetInt(SettingKeys.NearTurnThreshold);
    public Task<int> AbsentLimit() => GetInt(SettingKeys.AbsentLimit);
    public Task<int> ClsAttachDays() => GetInt(SettingKeys.ClsAttachDays);
    public Task<int> MaxFileMb() => GetInt(SettingKeys.MaxFileMb);
    public Task<int> RecheckReminderDays() => GetInt(SettingKeys.RecheckReminderDays);
    /// <summary>Thời gian khám trung bình (phút), tối thiểu 1 để giờ dự kiến luôn tăng theo số.</summary>
    public async Task<int> AvgExamMinutes() => Math.Max(1, await GetInt(SettingKeys.AvgExamMinutes));
    public Task<int> LateGraceMinutes() => GetInt(SettingKeys.LateGraceMinutes);
    public Task<int> ArriveBeforeMinutes() => GetInt(SettingKeys.ArriveBeforeMinutes);
    public Task<int> ArrivalReminderMinutes() => GetInt(SettingKeys.ArrivalReminderMinutes);
    public Task<int> LateCheckinCutoffMinutes() => GetInt(SettingKeys.LateCheckinCutoffMinutes);

    /// <summary>Toàn bộ cấu hình (giá trị trong DB, thiếu khóa nào lấy mặc định). Trả bản sao để nơi gọi không sửa được bộ nhớ đệm.</summary>
    public async Task<Dictionary<string, string>> GetAll() => new(await Load());

    public async Task<Dictionary<string, string>> Update(Dictionary<string, string> values)
    {
        foreach (var (key, value) in values)
        {
            if (!SettingKeys.Defaults.ContainsKey(key))
                throw new AppException(ErrorCode.Validation, $"Khóa cấu hình không hợp lệ: {key}");
            if (!int.TryParse(value, out var n) || n < 0)
                throw new AppException(ErrorCode.Validation, $"Giá trị của {key} phải là số nguyên không âm");

            var row = await db.SystemSettings.FindAsync(key);
            if (row == null) db.SystemSettings.Add(new SystemSetting { Key = key, Value = n.ToString() });
            else row.Value = n.ToString();
        }
        await db.SaveChangesAsync();
        _values = null;
        return await GetAll();
    }

    private async Task<Dictionary<string, string>> Load()
    {
        if (_values != null) return _values;
        var all = await db.SystemSettings.AsNoTracking().ToDictionaryAsync(s => s.Key, s => s.Value);
        foreach (var (k, v) in SettingKeys.Defaults) all.TryAdd(k, v);
        return _values = all;
    }
}
