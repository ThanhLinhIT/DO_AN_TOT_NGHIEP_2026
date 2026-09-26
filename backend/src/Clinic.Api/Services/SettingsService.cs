using Clinic.Api.Common;
using Clinic.Api.Data;
using Clinic.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Clinic.Api.Services;

/// <summary>Đọc/ghi tham số vận hành (QT-02). Giá trị đọc từ DB mỗi lần nên đổi cấu hình áp dụng ngay (FR-QT-04/05).</summary>
public class SettingsService(ClinicDbContext db)
{
    public async Task<int> GetInt(string key)
    {
        var s = await db.SystemSettings.AsNoTracking().FirstOrDefaultAsync(x => x.Key == key);
        var raw = s?.Value ?? SettingKeys.Defaults.GetValueOrDefault(key) ?? "0";
        return int.TryParse(raw, out var v) ? v : 0;
    }

    public Task<int> NearTurnThreshold() => GetInt(SettingKeys.NearTurnThreshold);
    public Task<int> AbsentLimit() => GetInt(SettingKeys.AbsentLimit);
    public Task<int> ClsAttachDays() => GetInt(SettingKeys.ClsAttachDays);
    public Task<int> MaxFileMb() => GetInt(SettingKeys.MaxFileMb);
    public Task<int> RecheckReminderDays() => GetInt(SettingKeys.RecheckReminderDays);

    public async Task<Dictionary<string, string>> GetAll()
    {
        var all = await db.SystemSettings.AsNoTracking().ToDictionaryAsync(s => s.Key, s => s.Value);
        foreach (var (k, v) in SettingKeys.Defaults) all.TryAdd(k, v);
        return all;
    }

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
        return await GetAll();
    }
}
