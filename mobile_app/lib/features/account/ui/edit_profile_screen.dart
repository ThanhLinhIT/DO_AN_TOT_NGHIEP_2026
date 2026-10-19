import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/field_label.dart';
import '../../../shared/widgets/section_card.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../profile/models/patient_profile.dart';

/// Sửa toàn bộ hồ sơ bệnh nhân (hành chính, liên hệ khẩn cấp, thông tin y tế).
/// API PUT ghi đè cả hồ sơ nên màn này luôn gửi đủ mọi trường.
class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  static const _bloodTypes = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

  final _formKey = GlobalKey<FormState>();
  late final PatientProfile _original;
  late final Map<String, TextEditingController> _c;
  final _dobText = TextEditingController();
  DateTime? _dob;
  Gender? _gender;
  String? _bloodType;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final p = _original = context.read<AuthController>().profile!;
    _c = {
      'fullName': TextEditingController(text: p.fullName),
      'cccd': TextEditingController(text: p.identityNumber ?? ''),
      'address': TextEditingController(text: p.address ?? ''),
      'occupation': TextEditingController(text: p.occupation ?? ''),
      'ecName': TextEditingController(text: p.emergencyContactName ?? ''),
      'ecPhone': TextEditingController(text: p.emergencyContactPhone ?? ''),
      'ecRelation': TextEditingController(text: p.emergencyContactRelation ?? ''),
      'allergy': TextEditingController(text: p.allergyNote ?? ''),
      'history': TextEditingController(text: p.medicalHistory ?? ''),
      'family': TextEditingController(text: p.familyHistory ?? ''),
    };
    _gender = p.gender;
    _bloodType = _bloodTypes.contains(p.bloodType) ? p.bloodType : null;
    if (p.dateOfBirth != null) _setDob(p.dateOfBirth!);
  }

  @override
  void dispose() {
    for (final c in [..._c.values, _dobText]) {
      c.dispose();
    }
    super.dispose();
  }

  void _setDob(DateTime d) {
    _dob = d;
    _dobText.text = Fmt.date(d);
  }

  String? _v(String key) {
    final t = _c[key]!.text.trim();
    return t.isEmpty ? null : t;
  }

  Future<void> _pickDob() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _dob ?? DateTime(now.year - 30),
      firstDate: DateTime(1900),
      lastDate: now,
      helpText: 'Chọn ngày sinh',
      initialEntryMode: DatePickerEntryMode.input,
    );
    if (picked != null) setState(() => _setDob(picked));
  }

  Future<void> _save() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;
    final updated = _original.copyWith(
      fullName: _c['fullName']!.text.trim().replaceAll(RegExp(r'\s+'), ' '),
      dateOfBirth: _dob,
      gender: _gender,
      address: _v('address'),
      identityNumber: _v('cccd'),
      occupation: _v('occupation'),
      bloodType: _bloodType,
      emergencyContactName: _v('ecName'),
      emergencyContactPhone: _v('ecPhone') == null ? null : Validators.normalizePhone(_v('ecPhone')!),
      emergencyContactRelation: _v('ecRelation'),
      allergyNote: _v('allergy'),
      medicalHistory: _v('history'),
      familyHistory: _v('family'),
    );
    setState(() => _saving = true);
    try {
      await context.read<AuthController>().saveProfile(updated);
      if (!mounted) return;
      showToast(context, 'Đã lưu hồ sơ');
      Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return HeaderPage(
      header: PageHeader(title: 'Hồ sơ cá nhân', subtitle: 'Mã BN ${_original.code}', back: true),
      bottom: AppButton(label: 'Lưu hồ sơ', icon: Icons.check_rounded, loading: _saving, onPressed: _save),
      body: Form(
        key: _formKey,
        autovalidateMode: AutovalidateMode.onUserInteraction,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
          children: [
            ErrorBanner(_error),
            SectionCard(
              title: 'Tài khoản',
              children: [_readOnly('Mã bệnh nhân', _original.code), _readOnly('Số điện thoại', _original.phone)],
            ),
            SectionCard(
              title: 'Thông tin cơ bản',
              children: [
                AppTextField(
                  label: 'Họ và tên',
                  required: true,
                  controller: _c['fullName'],
                  prefixIcon: Icons.person_outline,
                  validator: Validators.fullName,
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const FieldLabel('Ngày sinh', required: true),
                    TextFormField(
                      controller: _dobText,
                      readOnly: true,
                      onTap: _pickDob,
                      decoration: const InputDecoration(
                        hintText: 'dd/mm/yyyy',
                        prefixIcon: Icon(Icons.calendar_today_outlined, size: 19),
                      ),
                      validator: (_) => _dob == null ? 'Chọn ngày sinh' : null,
                    ),
                  ],
                ),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const FieldLabel('Giới tính', required: true),
                    SizedBox(
                      width: double.infinity,
                      child: SegmentedButton<Gender>(
                        segments: [for (final g in Gender.values) ButtonSegment(value: g, label: Text(g.label))],
                        selected: {if (_gender != null) _gender!},
                        emptySelectionAllowed: true,
                        showSelectedIcon: false,
                        onSelectionChanged: (s) => setState(() => _gender = s.firstOrNull ?? _gender),
                      ),
                    ),
                  ],
                ),
                AppTextField(
                  label: 'Số CCCD',
                  required: true,
                  controller: _c['cccd'],
                  prefixIcon: Icons.badge_outlined,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  maxLength: 12,
                  validator: Validators.cccd,
                ),
                AppTextField(
                  label: 'Địa chỉ thường trú',
                  required: true,
                  controller: _c['address'],
                  prefixIcon: Icons.home_outlined,
                  validator: (v) => Validators.required(v, 'Nhập địa chỉ'),
                ),
                AppTextField(label: 'Nghề nghiệp', controller: _c['occupation'], prefixIcon: Icons.work_outline),
              ],
            ),
            SectionCard(
              title: 'Người liên hệ khẩn cấp',
              children: [
                AppTextField(label: 'Họ tên', controller: _c['ecName'], prefixIcon: Icons.person_outline),
                AppTextField(
                  label: 'Số điện thoại',
                  controller: _c['ecPhone'],
                  prefixIcon: Icons.phone_outlined,
                  keyboardType: TextInputType.phone,
                  validator: (v) => (v ?? '').trim().isEmpty ? null : Validators.phone(v),
                ),
                AppTextField(
                  label: 'Quan hệ',
                  controller: _c['ecRelation'],
                  hint: 'VD: Vợ, Con, Bố',
                  prefixIcon: Icons.people_outline,
                ),
              ],
            ),
            SectionCard(
              title: 'Thông tin y tế',
              children: [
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
                AppTextField(
                  label: 'Tiền sử dị ứng',
                  controller: _c['allergy'],
                  hint: 'VD: Penicillin, hải sản',
                  helper: 'Bác sĩ sẽ thấy cảnh báo này khi khám',
                ),
                _multiline('Tiền sử bệnh', 'history', 'Bệnh mạn tính, phẫu thuật đã qua...'),
                _multiline('Tiền sử gia đình', 'family', 'Bệnh di truyền, bệnh của người thân...'),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _readOnly(String label, String value) {
    return Row(
      children: [
        Expanded(child: Text(label, style: const TextStyle(fontSize: 13.5, color: AppColors.textMuted))),
        Text(value, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.text)),
      ],
    );
  }

  Widget _multiline(String label, String key, String hint) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        FieldLabel(label),
        TextFormField(
          controller: _c[key],
          minLines: 2,
          maxLines: 5,
          maxLength: key == 'history' ? 2000 : 1000,
          decoration: InputDecoration(hintText: hint, counterText: ''),
        ),
      ],
    );
  }
}
