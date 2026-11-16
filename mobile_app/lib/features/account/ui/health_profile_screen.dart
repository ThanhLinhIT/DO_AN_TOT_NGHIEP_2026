import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/field_label.dart';
import '../../../shared/widgets/section_card.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../profile/models/patient_profile.dart';
import '../../visits/models/prescription.dart';

/// Dòng cảnh báo dị ứng; ghi chú đã mở đầu bằng "Dị ứng" thì không thêm tiền tố lần nữa.
String allergyLine(String note) {
  final t = note.trim();
  return t.toLowerCase().startsWith('dị ứng') ? t : 'Dị ứng: $t';
}

/// Hồ sơ sức khỏe: dị ứng (nổi bật trên cùng), nhóm máu, tiền sử bệnh và tiền sử gia đình.
/// Mở ra ở dạng xem, bấm bút chì để sửa. API PUT ghi đè cả hồ sơ nên khi lưu vẫn gửi kèm phần hành chính.
class HealthProfileScreen extends StatefulWidget {
  const HealthProfileScreen({super.key});

  @override
  State<HealthProfileScreen> createState() => _HealthProfileScreenState();
}

class _HealthProfileScreenState extends State<HealthProfileScreen> {
  static const _bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

  final _allergy = TextEditingController();
  final _history = TextEditingController();
  final _family = TextEditingController();
  String? _bloodType;
  bool _editing = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_allergy, _history, _family]) {
      c.dispose();
    }
    super.dispose();
  }

  void _startEdit() {
    final p = context.read<AuthController>().profile!;
    _allergy.text = p.allergyNote ?? '';
    _history.text = p.medicalHistory ?? '';
    _family.text = p.familyHistory ?? '';
    setState(() {
      _bloodType = _bloodTypes.contains(p.bloodType) ? p.bloodType : null;
      _error = null;
      _editing = true;
    });
  }

  static String? _v(TextEditingController c) {
    final t = c.text.trim();
    return t.isEmpty ? null : t;
  }

  Future<void> _save() async {
    setState(() => _error = null);
    final auth = context.read<AuthController>();
    final p = auth.profile!;
    final updated = p.copyWith(
      fullName: p.fullName,
      dateOfBirth: p.dateOfBirth,
      gender: p.gender,
      address: p.address,
      identityNumber: p.identityNumber,
      occupation: p.occupation,
      emergencyContactName: p.emergencyContactName,
      emergencyContactPhone: p.emergencyContactPhone,
      emergencyContactRelation: p.emergencyContactRelation,
      bloodType: _bloodType,
      allergyNote: _v(_allergy),
      medicalHistory: _v(_history),
      familyHistory: _v(_family),
    );
    setState(() => _saving = true);
    try {
      await auth.saveProfile(updated);
      if (!mounted) return;
      showToast(context, 'Đã lưu hồ sơ sức khỏe');
      setState(() => _editing = false);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final p = context.watch<AuthController>().profile;
    if (p == null) return const SizedBox.shrink();
    return PopScope(
      // Đang sửa mà bấm quay lại: về dạng xem, không rời màn.
      canPop: !_editing,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) setState(() => _editing = false);
      },
      child: HeaderPage(
        header: PageHeader(
          title: _editing ? 'Sửa hồ sơ sức khỏe' : 'Hồ sơ sức khỏe',
          back: true,
          actions: [if (!_editing) HeaderButton(icon: Icons.edit_outlined, tooltip: 'Sửa', onTap: _startEdit)],
        ),
        bottom: _editing ? AppButton(label: 'Lưu thay đổi', loading: _saving, onPressed: _save) : null,
        body: _editing ? _form() : _view(p),
      ),
    );
  }

  Widget _view(PatientProfile p) {
    bool has(String? v) => (v ?? '').trim().isNotEmpty;
    return PageList(
      children: [
        if (has(p.allergyNote))
          NoteBox(
            '${allergyLine(p.allergyNote!)}\nHiện cho bác sĩ ở đầu phiếu khám.',
            tone: NoteTone.danger,
            icon: Icons.warning_amber_rounded,
          )
        else
          const NoteBox('Chưa khai báo dị ứng. Nếu bạn dị ứng thuốc hoặc thức ăn, hãy bổ sung để bác sĩ biết.'),
        const SectionHeader('Chỉ số cơ bản', top: 18),
        AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          child: KeyValueList([
            ('Nhóm máu', has(p.bloodType) ? p.bloodType! : 'Chưa rõ'),
            ('Chiều cao', _num(p.latestBody?.heightCm, 'cm')),
            ('Cân nặng', _num(p.latestBody?.weightKg, 'kg')),
            ('BMI', _bmi(p.latestBody?.bmi)),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 8, 4, 0),
          child: Text(
            p.latestBody == null
                ? 'Chiều cao, cân nặng do nhân viên y tế đo khi bạn đi khám, sẽ hiện sau lượt khám đầu tiên.'
                : 'Đo ngày ${Fmt.date(p.latestBody!.measuredOn)} tại lượt khám gần nhất.',
            style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
          ),
        ),
        const SectionHeader('Tiền sử bệnh', top: 18),
        _TextCard(has(p.medicalHistory) ? p.medicalHistory!.trim() : null),
        const SectionHeader('Tiền sử gia đình', top: 18),
        _TextCard(has(p.familyHistory) ? p.familyHistory!.trim() : null),
        const SizedBox(height: 14),
        const NoteBox('Bác sĩ xem các thông tin này khi khám cho bạn.', tone: NoteTone.info),
      ],
    );
  }

  static String _num(double? v, String unit) {
    if (v == null) return 'Chưa đo';
    final text = v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);
    return '${text.replaceAll('.', ',')} $unit';
  }

  static String _bmi(double? v) =>
      v == null ? 'Chưa đo' : '${v.toStringAsFixed(1).replaceAll('.', ',')} · ${Rating.bmi(v).label}';

  Widget _form() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
      children: [
        ErrorBanner(_error),
        SectionCard(
          title: 'Dị ứng và nhóm máu',
          children: [
            AppTextField(
              label: 'Dị ứng',
              controller: _allergy,
              hint: 'Ví dụ: Penicillin, hải sản',
              helper: 'Bác sĩ sẽ thấy cảnh báo này khi khám',
            ),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const FieldLabel('Nhóm máu'),
                DropdownButtonFormField<String?>(
                  value: _bloodType,
                  isExpanded: true,
                  hint: const Text('Chưa rõ'),
                  items: [
                    const DropdownMenuItem<String?>(value: null, child: Text('Chưa rõ')),
                    for (final b in _bloodTypes) DropdownMenuItem<String?>(value: b, child: Text(b)),
                  ],
                  onChanged: (v) => setState(() => _bloodType = v),
                ),
              ],
            ),
          ],
        ),
        SectionCard(
          title: 'Tiền sử',
          children: [
            _multiline('Tiền sử bệnh', _history, 'Bệnh mạn tính, phẫu thuật đã qua...', 2000),
            _multiline('Tiền sử gia đình', _family, 'Bệnh di truyền, bệnh của người thân...', 1000),
          ],
        ),
      ],
    );
  }

  Widget _multiline(String label, TextEditingController c, String hint, int max) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FieldLabel(label),
        TextFormField(
          controller: c,
          minLines: 2,
          maxLines: 5,
          maxLength: max,
          decoration: InputDecoration(hintText: hint, counterText: ''),
        ),
      ],
    );
  }
}

class _TextCard extends StatelessWidget {
  const _TextCard(this.text);

  /// null = chưa khai báo.
  final String? text;

  @override
  Widget build(BuildContext context) => AppCard(
    child: SizedBox(
      width: double.infinity,
      child: Text(
        text ?? 'Chưa khai báo',
        style: TextStyle(fontSize: 14, height: 1.55, color: text == null ? AppColors.textSecondary : AppColors.text),
      ),
    ),
  );
}
