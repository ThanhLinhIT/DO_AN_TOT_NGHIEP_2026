import 'package:flutter/widgets.dart';
import 'package:provider/provider.dart';

import 'patient_hub.dart';

/// Gắn vào State của màn cần tự tải lại khi server báo lượt khám / lịch hẹn thay đổi.
/// Màn chỉ cần cài [onHubChanged].
mixin HubRefresh<T extends StatefulWidget> on State<T> {
  PatientHub? _hub;
  int _seen = 0;

  void onHubChanged();

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final hub = context.read<PatientHub>();
    if (identical(hub, _hub)) return;
    _hub?.removeListener(_listener);
    _hub = hub..addListener(_listener);
    _seen = hub.visitRevision;
  }

  void _listener() {
    final rev = _hub!.visitRevision;
    if (rev == _seen) return;
    _seen = rev;
    if (mounted) onHubChanged();
  }

  @override
  void dispose() {
    _hub?.removeListener(_listener);
    super.dispose();
  }
}
