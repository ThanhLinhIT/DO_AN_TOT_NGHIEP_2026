import 'package:flutter/widgets.dart';

/// Bản rỗng cho nền tảng không phải web: hệ điều hành đã cấp padding qua MediaQuery.
class WebSafeArea {
  static final ValueNotifier<EdgeInsets> insets = ValueNotifier(EdgeInsets.zero);

  static void init() {}
}
