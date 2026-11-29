import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../core/network/api_exception.dart';
import '../../../core/utils/validators.dart';
import '../../../shared/widgets/app_text_field.dart';
import '../../../shared/widgets/error_banner.dart';
import '../../../shared/widgets/loading_button.dart';
import '../../../shared/widgets/ui_kit.dart';
import '../state/auth_controller.dart';
import 'widgets/auth_title.dart';
import 'widgets/password_rules.dart';

/// BN-01: Đăng ký chỉ gồm SĐT + mật khẩu + nhập lại mật khẩu.
/// Thành công → AuthGate chuyển sang màn Thông tin cá nhân (bắt buộc trước khi vào app).
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _loading = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = null);
    if (!_formKey.currentState!.validate()) return;

    setState(() => _loading = true);
    try {
      await context.read<AuthController>().register(phone: _phone.text, password: _password.text);
      // Màn này được push lên trên LoginScreen; đóng nó để thấy màn do AuthGate chọn.
      if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Column(children: [const PageHeader(back: true), Expanded(child: _form())]),
      // Nút cố định ở đáy màn như mẫu thiết kế; đẩy lên khi bàn phím mở.
      bottomNavigationBar: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: BottomBar(child: LoadingButton(label: 'Tạo tài khoản', loading: _loading, onPressed: _submit)),
      ),
    );
  }

  Widget _form() {
    return Form(
      key: _formKey,
      autovalidateMode: AutovalidateMode.onUserInteraction,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
        children: [
          const AuthTitle(
            title: 'Đăng ký tài khoản',
            subtitle: 'Bắt đầu trải nghiệm khám chữa bệnh thuận tiện bằng cách đăng ký tài khoản.',
          ),
          const SizedBox(height: 18),
          ErrorBanner(_error),
          AppTextField(
            label: 'Số điện thoại',
            controller: _phone,
            hint: 'Số điện thoại liên hệ',
            prefixIcon: Icons.phone_outlined,
            keyboardType: TextInputType.phone,
            validator: Validators.phone,
          ),
          const SizedBox(height: 18),
          AppTextField(
            label: 'Mật khẩu',
            controller: _password,
            hint: 'Nhập mật khẩu',
            prefixIcon: Icons.lock_outline,
            password: true,
            validator: Validators.newPassword,
          ),
          PasswordRules(controller: _password),
          const SizedBox(height: 18),
          AppTextField(
            label: 'Nhập lại mật khẩu',
            controller: _confirm,
            hint: 'Nhập lại mật khẩu',
            prefixIcon: Icons.lock_outline,
            password: true,
            textInputAction: TextInputAction.done,
            validator: (v) => Validators.confirmPassword(v, _password.text),
            onFieldSubmitted: (_) => _submit(),
          ),
        ],
      ),
    );
  }
}
