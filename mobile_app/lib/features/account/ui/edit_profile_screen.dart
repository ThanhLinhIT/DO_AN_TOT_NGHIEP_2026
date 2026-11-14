import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/field_label.dart';
import '../../../shared/widgets/section_card.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/state/auth_controller.dart';
import '../../profile/models/patient_profile.dart';

/// Thông tin cá nhân: phần hành chính và người liên hệ khẩn cấp. Mở ra ở dạng xem, bấm bút chì để sửa.
/// Thông tin y tế nằm ở màn Hồ sơ sức khỏe; API PUT ghi đè cả hồ sơ nên khi lưu vẫn gửi kèm các trường đó.
class EditProfileScreen extends StatefulWidget {
  const EditProfileScreen({super.key});

  @override
  State<EditProfileScreen> createState() => _EditProfileScreenState();
}

class _EditProfileScreenState extends State<EditProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _c = {
    for (final k in ['fullName', 'cccd', 'address', 'occupation', 'ecName', 'ecPhone', 'ecRelation'])
      k: TextEditingController(),
  };
  final _dobText = TextEditingController();
  DateTime? _dob;
  Gender? _gender;
  bool _editing = false;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [..._c.values, _dobText]) {
      c.dispose();
    }
    super.dispose();
  }

  void _startEdit() {
    final p = context.read<AuthController>().profile!;
    _c['fullName']!.text = p.fullName;
    _c['cccd']!.text = p.identityNumber ?? '';
    _c['address']!.text = p.address ?? '';
    _c['occupation']!.text = p.occupation ?? '';
    _c['ecName']!.text = p.emergencyContactName ?? '';
    _c['ecPhone']!.text = p.emergencyContactPhone ?? '';
    _c['ecRelation']!.text = p.emergencyContactRelation ?? '';
    _gender = p.gender;
    _dob = p.dateOfBirth;
    _dobText.text = p.dateOfBirth == null ? '' : Fmt.date(p.dateOfBirth!);
    setState(() {
      _error = null;
      _editing = true;
    });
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
    if (picked == null) return;
    setState(() {
      _dob = picked;
      _dobText.text = Fmt.date(picked);
    });
  }

  Future<void> _save() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;
    final auth = context.read<AuthController>();
    final p = auth.profile!;
    final updated = p.copyWith(
      fullName: _c['fullName']!.text.trim().replaceAll(RegExp(r'\s+'), ' '),
      dateOfBirth: _dob,
      gender: _gender,
      address: _v('address'),
      identityNumber: _v('cccd'),
      occupation: _v('occupation'),
      emergencyContactName: _v('ecName'),
      emergencyContactPhone: _v('ecPhone') == null ? null : Validators.normalizePhone(_v('ecPhone')!),
      emergencyContactRelation: _v('ecRelation'),
      bloodType: p.bloodType,
      allergyNote: p.allergyNote,
      medicalHistory: p.medicalHistory,
      familyHistory: p.familyHistory,
    );
    setState(() => _saving = true);
    try {
      await auth.saveProfile(updated);
      if (!mounted) return;
      showToast(context, 'Đã lưu thông tin cá nhân');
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
          title: _editing ? 'Sửa thông tin cá nhân' : 'Thông tin cá nhân',
          back: true,
          actions: [if (!_editing) HeaderButton(icon: Icons.edit_outlined, tooltip: 'Sửa', onTap: _startEdit)],
        ),
        bottom: _editing ? AppButton(label: 'Lưu thay đổi', loading: _saving, onPressed: _save) : null,
        body: _editing ? _form() : _view(p),
      ),
    );
  }

  Widget _view(PatientProfile p) {
    String or(String? v) => (v ?? '').trim().isEmpty ? 'Chưa có' : v!.trim();
    final contact = [
      or(p.emergencyContactName),
      if ((p.emergencyContactRelation ?? '').trim().isNotEmpty) '(${p.emergencyContactRelation!.trim()})',
    ].join(' ');
    return PageList(
      children: [
        AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          child: KeyValueList([
            ('Họ và tên', p.fullName),
            ('Mã bệnh nhân', p.code),
            ('Ngày sinh', p.dateOfBirth == null ? 'Chưa có' : Fmt.date(p.dateOfBirth!)),
            ('Giới tính', p.gender?.label ?? 'Chưa có'),
            ('Số điện thoại', p.phone),
            ('CCCD', or(p.identityNumber)),
            ('Nghề nghiệp', or(p.occupation)),
            ('Địa chỉ', or(p.address)),
          ]),
        ),
        const SectionHeader('Liên hệ khẩn cấp', top: 18),
        AppCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
          child: KeyValueList([('Người liên hệ', contact), ('Số điện thoại', or(p.emergencyContactPhone))]),
        ),
      ],
    );
  }

  Widget _form() {
    return Form(
      key: _formKey,
      autovalidateMode: AutovalidateMode.onUserInteraction,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 6, 16, 28),
        children: [
          ErrorBanner(_error),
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
                hint: 'Ví dụ: Vợ, Con, Bố',
                prefixIcon: Icons.people_outline,
              ),
            ],
          ),
        ],
      ),
    );
  }
}
