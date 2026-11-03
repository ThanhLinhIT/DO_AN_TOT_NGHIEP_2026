import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_app/core/config/app_config.dart';

void main() {
  test('AppConfig.appVersion khớp version trong pubspec.yaml', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    final match = RegExp(r'^version:\s*([^+\s]+)', multiLine: true).firstMatch(pubspec);
    expect(match, isNotNull);
    expect(AppConfig.appVersion, match!.group(1));
  });
}
