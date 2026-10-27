import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/field_label.dart';
import '../../../shared/widgets/loading_button.dart';
import '../../../shared/widgets/section_card.dart';
import '../../auth/state/auth_controller.dart';
import '../data/provinces.dart';
import '../models/patient_profile.dart';

/// BN-02: khai báo thông tin cá nhân bắt buộc ngay sau khi đăng ký
/// (hoặc khi đăng nhập mà hồ sơ còn thiếu). Không có nút quay lại — chỉ Đăng xuất.
class ProfileSetupScreen extends StatefulWidget {
  const ProfileSetupScreen({super.key});

  @override
  State<ProfileSetupScreen> createState() => _ProfileSetupScreenState();
}

class _ProfileSetupScreenState extends State<ProfileSetupScreen> {
  final _formKey = GlobalKey<FormState>();
  final _fullName = TextEditingController();
  final _dobText = TextEditingController();
  final _cccd = TextEditingController();
  final _ward = TextEditingController();
  final _street = TextEditingController();
  final _allergy = TextEditingController();
  DateTime? _dob;
  Gender? _gender;
  String? _province;
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _prefill(context.read<AuthController>().profile);
  }

  @override
  void dispose() {
    for (final c in [_fullName, _dobText, _cccd, _ward, _street, _allergy]) {
      c.dispose();
    }
    super.dispose();
  }

  /// Điền sẵn phần đã có (VD: lễ tân đã nhập một phần hồ sơ tại quầy).
  void _prefill(PatientProfile? p) {
    if (p == null) return;
    _fullName.text = p.fullName;
    _cccd.text = p.identityNumber ?? '';
    _allergy.text = p.allergyNote ?? '';
    _gender = p.gender;
    if (p.dateOfBirth != null) _setDob(p.dateOfBirth!);

    // Địa chỉ lưu dạng "số nhà, phường/xã, tỉnh" — tách lại nếu đúng khuôn này.
    final parts = (p.address ?? '').split(', ');
    if (parts.length >= 3 && provinces.contains(parts.last)) {
      _province = parts.last;
      _ward.text = parts[parts.length - 2];
      _street.text = parts.sublist(0, parts.length - 2).join(', ');
    }
  }

  void _setDob(DateTime d) {
    _dob = d;
    _dobText.text = '${d.day.toString().padLeft(2, '0')}/${d.month.toString().padLeft(2, '0')}/${d.year}';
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

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;

    final auth = context.read<AuthController>();
    final updated = auth.profile!.copyWithPersonalInfo(
      fullName: _fullName.text.trim().replaceAll(RegExp(r'\s+'), ' '),
      dateOfBirth: _dob!,
      gender: _gender!,
      identityNumber: _cccd.text,
      address: '${_street.text.trim()}, ${_ward.text.trim()}, $_province',
      allergyNote: _allergy.text.trim().isEmpty ? null : _allergy.text.trim(),
    );

    setState(() => _loading = true);
    try {
      await auth.saveProfile(updated); // AuthGate chuyển sang giao diện chính
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final phone = context.select<AuthController, String>((a) => a.user?.phone ?? '');
    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        automaticallyImplyLeading: false,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Thông tin cá nhân'),
            Text(
              'Bước 2/2 · Tài khoản $phone',
              style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w400, color: AppColors.textMuted),
            ),
          ],
        ),
        actions: [TextButton(onPressed: () => context.read<AuthController>().logout(), child: const Text('Đăng xuất'))],
      ),
      body: Form(
        key: _formKey,
        autovalidateMode: AutovalidateMode.onUserInteraction,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
          children: [
            const _InfoNote(),
            ErrorBanner(_error),
            SectionCard(
              title: 'Thông tin cơ bản',
              children: [
                AppTextField(
                  label: 'Họ và tên',
                  required: true,
                  controller: _fullName,
                  hint: 'Nguyễn Văn A',
                  prefixIcon: Icons.person_outline,
                  validator: Validators.fullName,
                ),
                _dobField(),
                _genderField(),
              ],
            ),
            SectionCard(
              title: 'Giấy tờ tùy thân',
              children: [
                AppTextField(
                  label: 'Số CCCD',
                  required: true,
                  controller: _cccd,
                  hint: '12 chữ số',
                  prefixIcon: Icons.badge_outlined,
                  helper: '12 chữ số in trên căn cước công dân',
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  maxLength: 12,
                  validator: Validators.cccd,
                ),
              ],
            ),
            SectionCard(
              title: 'Địa chỉ thường trú',
              children: [
                _provinceField(),
                AppTextField(
                  label: 'Phường / Xã',
                  required: true,
                  controller: _ward,
                  hint: 'VD: Phường Bến Thành',
                  validator: (v) => Validators.required(v, 'Nhập phường / xã'),
                ),
                AppTextField(
                  label: 'Số nhà, tên đường',
                  required: true,
                  controller: _street,
                  hint: 'VD: 12 Lê Lợi',
                  validator: (v) => Validators.required(v, 'Nhập số nhà, tên đường hoặc thôn / ấp'),
                ),
              ],
            ),
            SectionCard(
              title: 'Thông tin y tế',
              children: [
                AppTextField(
                  label: 'Tiền sử dị ứng',
                  controller: _allergy,
                  hint: 'VD: Penicillin, hải sản',
                  helper: 'Không bắt buộc — bác sĩ sẽ thấy cảnh báo này khi khám',
                  textInputAction: TextInputAction.done,
                ),
              ],
            ),
            LoadingButton(label: 'Hoàn tất và vào ứng dụng', icon: Icons.check, loading: _loading, onPressed: _submit),
          ],
        ),
      ),
    );
  }

  Widget _dobField() {
    return Column(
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
    );
  }

  Widget _genderField() {
    return FormField<Gender>(
      initialValue: _gender,
      validator: (_) => _gender == null ? 'Chọn giới tính' : null,
      builder:
          (field) => Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const FieldLabel('Giới tính', required: true),
              Row(
                children: [
                  for (final g in Gender.values) ...[
                    if (g != Gender.values.first) const SizedBox(width: 9),
                    Expanded(
                      child: _GenderOption(
                        label: g.label,
                        selected: _gender == g,
                        hasError: field.hasError,
                        onTap: () {
                          setState(() => _gender = g);
                          field.didChange(g);
                        },
                      ),
                    ),
                  ],
                ],
              ),
              if (field.hasError)
                Padding(
                  padding: const EdgeInsets.only(top: 6, left: 12),
                  child: Text(field.errorText!, style: const TextStyle(fontSize: 13, color: AppColors.danger)),
                ),
            ],
          ),
    );
  }

  Widget _provinceField() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const FieldLabel('Tỉnh / Thành phố', required: true),
        DropdownButtonFormField<String>(
          value: _province,
          isExpanded: true,
          hint: const Text('Chọn tỉnh / thành phố'),
          items: [for (final p in provinces) DropdownMenuItem(value: p, child: Text(p))],
          onChanged: (v) => setState(() => _province = v),
          validator: (v) => v == null ? 'Chọn tỉnh / thành phố' : null,
        ),
      ],
    );
  }
}

class _InfoNote extends StatelessWidget {
  const _InfoNote();

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 11),
      decoration: BoxDecoration(color: AppColors.primaryTint, borderRadius: BorderRadius.circular(10)),
      child: const Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline, size: 18, color: AppColors.primary),
          SizedBox(width: 9),
          Expanded(
            child: Text(
              'Thông tin dùng để lập hồ sơ khám và đối chiếu khi check-in. Vui lòng khai báo đúng như trên CCCD.',
              style: TextStyle(fontSize: 13.5, color: AppColors.text, height: 1.5),
            ),
          ),
        ],
      ),
    );
  }
}

class _GenderOption extends StatelessWidget {
  const _GenderOption({required this.label, required this.selected, required this.hasError, required this.onTap});

  final String label;
  final bool selected;
  final bool hasError;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final borderColor = selected ? AppColors.primary : (hasError ? AppColors.danger : AppColors.inputBorder);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        height: 50,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: selected ? AppColors.primaryTint : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: borderColor, width: 1.5),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: selected ? AppColors.primary : AppColors.textSecondary,
          ),
        ),
      ),
    );
  }
}
