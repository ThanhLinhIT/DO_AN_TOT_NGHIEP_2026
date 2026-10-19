import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../../auth/data/auth_repository.dart';
import '../../auth/ui/widgets/password_rules.dart';

/// Đổi mật khẩu: nhập mật khẩu hiện tại + mật khẩu mới (theo quy tắc lúc đăng ký) + nhập lại.
class ChangePasswordScreen extends StatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  State<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends State<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _new = TextEditingController();
  final _confirm = TextEditingController();
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_current, _new, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;
    setState(() => _saving = true);
    try {
      await context.read<AuthRepository>().changePassword(current: _current.text, next: _new.text);
      if (!mounted) return;
      showToast(context, 'Đã đổi mật khẩu');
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
      header: const PageHeader(title: 'Đổi mật khẩu', back: true),
      bottom: AppButton(label: 'Lưu mật khẩu mới', icon: Icons.check_rounded, loading: _saving, onPressed: _submit),
      body: Form(
        key: _formKey,
        autovalidateMode: AutovalidateMode.onUserInteraction,
        child: PageList(
          children: [
            ErrorBanner(_error),
            AppCard(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AppTextField(
                    label: 'Mật khẩu hiện tại',
                    controller: _current,
                    password: true,
                    prefixIcon: Icons.lock_outline,
                    hint: 'Nhập mật khẩu đang dùng',
                    validator: Validators.loginPassword,
                  ),
                  const SizedBox(height: 16),
                  AppTextField(
                    label: 'Mật khẩu mới',
                    controller: _new,
                    password: true,
                    prefixIcon: Icons.lock_reset_outlined,
                    hint: 'Nhập mật khẩu mới',
                    validator: (v) {
                      final rule = Validators.newPassword(v);
                      if (rule != null) return rule;
                      return v == _current.text ? 'Mật khẩu mới phải khác mật khẩu hiện tại' : null;
                    },
                  ),
                  const SizedBox(height: 8),
                  PasswordRules(controller: _new),
                  const SizedBox(height: 16),
                  AppTextField(
                    label: 'Nhập lại mật khẩu mới',
                    controller: _confirm,
                    password: true,
                    prefixIcon: Icons.lock_outline,
                    hint: 'Nhập lại để xác nhận',
                    textInputAction: TextInputAction.done,
                    validator: (v) => Validators.confirmPassword(v, _new.text),
                    onFieldSubmitted: (_) => _submit(),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            const NoteBox(
              'Quên mật khẩu hiện tại? Vui lòng mang CCCD đến quầy tiếp đón để được cấp lại mật khẩu.',
              tone: NoteTone.info,
            ),
          ],
        ),
      ),
    );
  }
}
