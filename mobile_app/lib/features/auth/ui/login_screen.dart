import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/config/app_config.dart';
import '../../../core/network/api_exception.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/loading_button.dart';
import '../state/auth_controller.dart';
import 'register_screen.dart';
import 'widgets/auth_title.dart';
import 'widgets/login_header.dart';

/// BN-01: màn Đăng nhập — màn đầu tiên khi chưa có phiên.
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    // Bị đưa về đây do phiên hết hạn → báo một lần.
    final auth = context.read<AuthController>();
    _error = auth.sessionMessage;
    auth.sessionMessage = null;
  }

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;

    setState(() => _loading = true);
    try {
      // Thành công → AuthGate tự chuyển màn theo AuthStatus, màn này không cần điều hướng.
      await context.read<AuthController>().login(phone: _phone.text, password: _password.text);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _forgotPassword() {
    ScaffoldMessenger.of(
      context,
    ).showSnackBar(const SnackBar(content: Text('Vui lòng liên hệ quầy tiếp đón để được cấp lại mật khẩu.')));
  }

  void _openRegister() {
    Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RegisterScreen()));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.white,
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const LoginHeader(),
            // Tấm trắng bo góc phủ lên phần đầu xanh
            Transform.translate(
              offset: const Offset(0, -20),
              child: Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
                ),
                padding: EdgeInsets.fromLTRB(20, 24, 20, 4 + MediaQuery.paddingOf(context).bottom),
                child: _form(),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _form() {
    return Form(
      key: _formKey,
      autovalidateMode: AutovalidateMode.onUserInteraction,
      child: AutofillGroup(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const AuthTitle(title: 'Đăng nhập', subtitle: 'Sử dụng tài khoản đã đăng ký để tiếp tục'),
            const SizedBox(height: 28),
            ErrorBanner(_error),
            AppTextField(
              label: 'Tài khoản đăng nhập',
              controller: _phone,
              hint: 'Nhập số điện thoại',
              prefixIcon: Icons.phone_outlined,
              keyboardType: TextInputType.phone,
              autofillHints: const [AutofillHints.telephoneNumber],
              validator: Validators.phone,
            ),
            const SizedBox(height: 18),
            AppTextField(
              label: 'Mật khẩu',
              controller: _password,
              hint: 'Nhập mật khẩu',
              prefixIcon: Icons.lock_outline,
              password: true,
              textInputAction: TextInputAction.done,
              autofillHints: const [AutofillHints.password],
              validator: Validators.loginPassword,
              onFieldSubmitted: (_) => _submit(),
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(onPressed: _forgotPassword, child: const Text('Quên mật khẩu?')),
            ),
            const SizedBox(height: 8),
            LoadingButton(label: 'Đăng nhập', loading: _loading, onPressed: _submit),
            const SizedBox(height: 28),
            const Text(
              'Chưa có tài khoản?',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14.5, color: AppColors.text),
            ),
            const SizedBox(height: 12),
            OutlinedButton(onPressed: _loading ? null : _openRegister, child: const Text('Đăng ký')),
            const SizedBox(height: 28),
            const Text(
              'Phiên bản ${AppConfig.appVersion} · Người sáng lập ${AppConfig.founder}',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, color: AppColors.textMuted),
            ),
            const SizedBox(height: 4),
            const Text(
              '© 2026 ${AppConfig.founder} · ${AppConfig.appShortName}',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.5, color: AppColors.textMuted),
            ),
          ],
        ),
      ),
    );
  }
}
