import 'dart:convert';
import 'dart:typed_data';
import 'package:camera/camera.dart';
import 'package:flutter/material.dart';
import 'package:google_mlkit_face_detection/google_mlkit_face_detection.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:provider/provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../models/pos_models.dart';
import '../providers/pos_provider.dart';
import '../services/thermal_printer_service.dart';

enum _LivenessStep {
  initializing,
  needFace,
  turnLeft,
  turnRight,
  smileOrBlink,
  verified,
}

// ============================================================================
// 1. DIALOG CHECK-IN KASIR (NAMA + KAS STARTING + GOOGLE ML KIT FACE LIVENESS)
//    Anti-Spoofing: Gelas kopi / benda mati / foto statis DITOLAK 100%
//    Tahap: 1) Deteksi Wajah -> 2) Toleh Kiri -> 3) Toleh Kanan -> 4) Senyum/Kedip
// ============================================================================
class ShiftCheckInDialog extends StatefulWidget {
  final bool canDismiss;
  const ShiftCheckInDialog({super.key, required this.canDismiss});

  @override
  State<ShiftCheckInDialog> createState() => _ShiftCheckInDialogState();
}

class _ShiftCheckInDialogState extends State<ShiftCheckInDialog> {
  final _nameCtrl = TextEditingController();
  final _cashCtrl = TextEditingController(text: '200000');

  CameraController? _cameraCtrl;
  CameraDescription? _frontCamera;
  late final FaceDetector _faceDetector;

  _LivenessStep _step = _LivenessStep.initializing;
  int _faceCount = 0;
  String _hint = 'Menyiapkan kamera depan & AI Deteksi Wajah...';
  bool _isProcessingFrame = false;
  DateTime _lastProcessed = DateTime.fromMillisecondsSinceEpoch(0);
  double _firstTurnSign = 0;

  Uint8List? _faceBytes;
  String? _faceBase64;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final prof = context.read<PosProvider>().profile;
    if (prof != null && prof.fullName.toLowerCase() != 'bar') {
      _nameCtrl.text = prof.fullName;
    }

    _faceDetector = FaceDetector(
      options: FaceDetectorOptions(
        enableClassification: true, // smilingProbability & eyeOpenProbability
        enableTracking: true,
        minFaceSize: 0.18,
        performanceMode: FaceDetectorMode.fast,
      ),
    );

    _initLiveCamera();
  }

  @override
  void dispose() {
    _stopCamera();
    _faceDetector.close();
    _nameCtrl.dispose();
    _cashCtrl.dispose();
    super.dispose();
  }

  Future<void> _stopCamera() async {
    final ctrl = _cameraCtrl;
    _cameraCtrl = null;
    if (ctrl != null) {
      try {
        if (ctrl.value.isStreamingImages) {
          await ctrl.stopImageStream();
        }
      } catch (_) {}
      try {
        await ctrl.dispose();
      } catch (_) {}
    }
  }

  Future<void> _initLiveCamera() async {
    setState(() {
      _step = _LivenessStep.initializing;
      _faceBytes = null;
      _faceBase64 = null;
      _firstTurnSign = 0;
      _error = null;
      _hint = 'Meminta izin & membuka kamera depan...';
    });

    final camPerm = await Permission.camera.request();
    if (!camPerm.isGranted) {
      if (!mounted) return;
      setState(() => _error = 'Izin kamera wajib diaktifkan untuk Check-In.');
      return;
    }

    try {
      final cameras = await availableCameras();
      if (cameras.isEmpty) {
        if (!mounted) return;
        setState(() => _error = 'Kamera tidak ditemukan pada perangkat ini.');
        return;
      }

      _frontCamera = cameras.firstWhere(
        (c) => c.lensDirection == CameraLensDirection.front,
        orElse: () => cameras.first,
      );

      final ctrl = CameraController(
        _frontCamera!,
        ResolutionPreset.medium,
        enableAudio: false,
        imageFormatGroup: ImageFormatGroup.nv21,
      );

      await ctrl.initialize();
      if (!mounted) {
        await ctrl.dispose();
        return;
      }

      _cameraCtrl = ctrl;
      setState(() {
        _step = _LivenessStep.needFace;
        _hint = 'Arahkan wajah manusia ke dalam lingkaran kamera...';
      });

      await ctrl.startImageStream(_onCameraImage);
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal membuka kamera depan: $e');
    }
  }

  InputImage? _buildInputImage(CameraImage image) {
    final cam = _frontCamera;
    if (cam == null) return null;

    final rotation =
        InputImageRotationValue.fromRawValue(cam.sensorOrientation) ??
            InputImageRotation.rotation270deg;

    final format = InputImageFormatValue.fromRawValue(image.format.raw);
    if (format == null) return null;

    if (image.planes.isEmpty) return null;

    final bytes = image.planes.length == 1
        ? image.planes.first.bytes
        : Uint8List.fromList(
            image.planes.expand((p) => p.bytes).toList(),
          );

    return InputImage.fromBytes(
      bytes: bytes,
      metadata: InputImageMetadata(
        size: Size(image.width.toDouble(), image.height.toDouble()),
        rotation: rotation,
        format: format,
        bytesPerRow: image.planes.first.bytesPerRow,
      ),
    );
  }

  Future<void> _onCameraImage(CameraImage image) async {
    if (_isProcessingFrame || _step == _LivenessStep.verified) return;
    final now = DateTime.now();
    if (now.difference(_lastProcessed).inMilliseconds < 180) return;

    _isProcessingFrame = true;
    _lastProcessed = now;

    try {
      final inputImage = _buildInputImage(image);
      if (inputImage == null) {
        _isProcessingFrame = false;
        return;
      }

      final faces = await _faceDetector.processImage(inputImage);
      if (!mounted || _step == _LivenessStep.verified) {
        _isProcessingFrame = false;
        return;
      }

      if (faces.isEmpty) {
        setState(() {
          _faceCount = 0;
          _step = _LivenessStep.needFace;
          _firstTurnSign = 0;
          _hint = 'Wajah manusia TIDAK terdeteksi! (Gelas/objek lain ditolak)';
        });
      } else if (faces.length > 1) {
        setState(() {
          _faceCount = faces.length;
          _hint = 'Terdeteksi ${faces.length} wajah. Harus 1 kasir saja.';
        });
      } else {
        final face = faces.first;
        final yaw = face.headEulerAngleY ?? 0.0;
        final smile = face.smilingProbability ?? 0.0;
        final leftEye = face.leftEyeOpenProbability ?? 1.0;
        final rightEye = face.rightEyeOpenProbability ?? 1.0;
        final isBlinking = leftEye < 0.35 || rightEye < 0.35;
        final isSmiling = smile > 0.55;

        if (_step == _LivenessStep.needFace) {
          setState(() {
            _faceCount = 1;
            _step = _LivenessStep.turnLeft;
            _hint = 'Langkah 1/3: Wajah terdeteksi! Toleh kepala ke KIRI ←';
          });
        } else if (_step == _LivenessStep.turnLeft) {
          if (yaw.abs() > 14.0) {
            setState(() {
              _faceCount = 1;
              _firstTurnSign = yaw > 0 ? 1.0 : -1.0;
              _step = _LivenessStep.turnRight;
              _hint = 'Langkah 2/3: Bagus! Sekarang toleh ke sisi KANAN →';
            });
          } else {
            setState(() => _faceCount = 1);
          }
        } else if (_step == _LivenessStep.turnRight) {
          final turnedOpposite = (_firstTurnSign > 0 && yaw < -14.0) ||
              (_firstTurnSign < 0 && yaw > 14.0);
          if (turnedOpposite) {
            setState(() {
              _faceCount = 1;
              _step = _LivenessStep.smileOrBlink;
              _hint = 'Langkah 3/3: Hadap depan lalu SENYUM atau KEDIP 😊';
            });
          } else {
            setState(() => _faceCount = 1);
          }
        } else if (_step == _LivenessStep.smileOrBlink) {
          final lookingCenter = yaw.abs() < 14.0;
          if (lookingCenter && (isSmiling || isBlinking)) {
            await _captureVerifiedSnapshot();
            return;
          } else {
            setState(() => _faceCount = 1);
          }
        }
      }
    } catch (_) {
      // Ignore single frame error
    } finally {
      _isProcessingFrame = false;
    }
  }

  Future<void> _captureVerifiedSnapshot() async {
    final ctrl = _cameraCtrl;
    if (ctrl == null) return;
    try {
      if (ctrl.value.isStreamingImages) {
        await ctrl.stopImageStream();
      }
      final xfile = await ctrl.takePicture();
      final bytes = await xfile.readAsBytes();
      final b64 = 'data:image/jpeg;base64,${base64Encode(bytes)}';
      await _stopCamera();
      if (!mounted) return;
      setState(() {
        _faceBytes = bytes;
        _faceBase64 = b64;
        _step = _LivenessStep.verified;
        _hint = 'Verifikasi Wajah Manusia Nyata BERHASIL!';
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = 'Gagal menyimpan foto wajah: $e');
    }
  }

  Future<void> _submit() async {
    final name = _nameCtrl.text.trim();
    if (name.length < 2) {
      setState(() => _error = 'Nama kasir yang bertugas wajib diisi.');
      return;
    }
    if (_faceBase64 == null || _step != _LivenessStep.verified) {
      setState(() => _error =
          'Verifikasi AI Liveness belum selesai (Toleh Kiri → Kanan → Senyum/Kedip).');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final shift = await context.read<PosProvider>().performCheckIn(
            cashierName: name,
            startingCash: double.tryParse(_cashCtrl.text) ?? 0,
            facePhotoBase64: _faceBase64!,
          );
      if (!mounted) return;
      Navigator.pop(context, shift);
    } catch (e) {
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final stepIdx = _step == _LivenessStep.turnLeft
        ? 1
        : _step == _LivenessStep.turnRight
            ? 2
            : _step == _LivenessStep.smileOrBlink
                ? 3
                : _step == _LivenessStep.verified
                    ? 4
                    : 0;

    return PopScope(
      canPop: widget.canDismiss,
      child: Dialog(
        backgroundColor: AppColors.cream50,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500, maxHeight: 690),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.all(9),
                      decoration: BoxDecoration(
                        color: AppColors.amberBar,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Icon(Icons.verified_user,
                          color: Colors.white),
                    ),
                    const SizedBox(width: 10),
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Check-In Kasir + AI Liveness Wajah',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                              color: AppColors.espresso950,
                            ),
                          ),
                          Text(
                            'Anti-Spoofing Google ML Kit: Toleh Kiri → Kanan → Senyum/Kedip',
                            style: TextStyle(
                              fontSize: 11,
                              color: AppColors.espresso600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (widget.canDismiss)
                      IconButton(
                        onPressed: () {
                          _stopCamera();
                          Navigator.pop(context);
                        },
                        icon: const Icon(Icons.close),
                      ),
                  ],
                ),
                const Divider(),
                if (_error != null)
                  Container(
                    margin: const EdgeInsets.only(bottom: 10),
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: Colors.red.shade50,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.red.shade300),
                    ),
                    child: Text(
                      _error!,
                      style: TextStyle(
                        color: Colors.red.shade900,
                        fontWeight: FontWeight.w700,
                        fontSize: 12,
                      ),
                    ),
                  ),
                TextField(
                  controller: _nameCtrl,
                  decoration: const InputDecoration(
                    labelText: '1. Nama Kasir yang Bertugas *',
                    hintText: 'Contoh: Budi Santoso (Shift Pagi)',
                    prefixIcon: Icon(Icons.person_outline),
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _cashCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: '2. Kas Starting / Modal Laci Harian (Rp) *',
                    prefixIcon: Icon(Icons.account_balance_wallet_outlined),
                  ),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [0, 100000, 200000, 300000, 500000]
                      .map(
                        (v) => ActionChip(
                          label: Text(formatRupiah(v),
                              style: const TextStyle(fontSize: 11)),
                          onPressed: () =>
                              setState(() => _cashCtrl.text = v.toString()),
                        ),
                      )
                      .toList(),
                ),
                const SizedBox(height: 12),
                // Live Camera + ML Kit Liveness Box
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(14),
                    border: Border.all(color: AppColors.cream300),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          _stepBadge('1. Toleh Kiri', stepIdx > 1, stepIdx == 1),
                          const SizedBox(width: 6),
                          _stepBadge('2. Toleh Kanan', stepIdx > 2, stepIdx == 2),
                          const SizedBox(width: 6),
                          _stepBadge(
                              '3. Senyum/Kedip', stepIdx >= 4, stepIdx == 3),
                        ],
                      ),
                      const SizedBox(height: 10),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(12),
                        child: SizedBox(
                          height: 220,
                          child: Stack(
                            fit: StackFit.expand,
                            children: [
                              if (_faceBytes != null)
                                Image.memory(_faceBytes!, fit: BoxFit.cover)
                              else if (_cameraCtrl != null &&
                                  _cameraCtrl!.value.isInitialized)
                                FittedBox(
                                  fit: BoxFit.cover,
                                  child: SizedBox(
                                    width: _cameraCtrl!
                                        .value.previewSize!.height,
                                    height:
                                        _cameraCtrl!.value.previewSize!.width,
                                    child: CameraPreview(_cameraCtrl!),
                                  ),
                                )
                              else
                                Container(
                                  color: AppColors.espresso950,
                                  alignment: Alignment.center,
                                  child: const CircularProgressIndicator(
                                    color: Colors.amber,
                                  ),
                                ),
                              if (_faceBytes == null)
                                Center(
                                  child: Container(
                                    width: 130,
                                    height: 165,
                                    decoration: BoxDecoration(
                                      borderRadius: BorderRadius.circular(90),
                                      border: Border.all(
                                        width: 3,
                                        color: _faceCount == 1
                                            ? Colors.greenAccent
                                            : Colors.redAccent,
                                      ),
                                    ),
                                  ),
                                ),
                              Positioned(
                                left: 8,
                                right: 8,
                                bottom: 8,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 10, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: _step == _LivenessStep.verified
                                        ? AppColors.emerald
                                            .withValues(alpha: 0.92)
                                        : _faceCount == 1
                                            ? AppColors.amberBar
                                                .withValues(alpha: 0.94)
                                            : AppColors.danger
                                                .withValues(alpha: 0.9),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Text(
                                    _hint,
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w900,
                                      fontSize: 11,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      if (_faceBytes != null) ...[
                        const SizedBox(height: 8),
                        OutlinedButton.icon(
                          onPressed: _initLiveCamera,
                          icon: const Icon(Icons.refresh, size: 16),
                          label: const Text('Ulangi Verifikasi Wajah'),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  height: 50,
                  child: ElevatedButton.icon(
                    onPressed: (_submitting ||
                            _faceBase64 == null ||
                            _step != _LivenessStep.verified)
                        ? null
                        : _submit,
                    icon: _submitting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.check_circle_outline),
                    label: const Text('CHECK-IN & MULAI SHIFT KASIR'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _stepBadge(String text, bool done, bool current) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 4),
        decoration: BoxDecoration(
          color: done
              ? AppColors.emerald
              : current
                  ? AppColors.amberBar
                  : AppColors.cream100,
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(
          done ? '✓ $text' : text,
          textAlign: TextAlign.center,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 10,
            fontWeight: FontWeight.w900,
            color: (done || current) ? Colors.white : AppColors.espresso700,
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 2. DIALOG SETTLEMENT CLOSING KASIR (REKAP BILL, ITEM, CASH, TRF, QRIS + PRINT)
// ============================================================================
class ShiftSettlementDialog extends StatefulWidget {
  final CashierShiftModel shift;
  final bool mustSettleBeforeNewShift;
  const ShiftSettlementDialog({
    super.key,
    required this.shift,
    required this.mustSettleBeforeNewShift,
  });

  @override
  State<ShiftSettlementDialog> createState() => _ShiftSettlementDialogState();
}

class _ShiftSettlementDialogState extends State<ShiftSettlementDialog> {
  final _actualCashCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  final _printer = ThermalPrinterService();

  bool _submitting = false;
  bool _printing = false;
  String? _error;
  SettlementRecapModel? _completedRecap;

  @override
  void dispose() {
    _actualCashCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pos = context.watch<PosProvider>();
    final shift = widget.shift;

    int uniqueBills = 0;
    int barBills = 0, barItems = 0;
    double barCash = 0, barTransfer = 0, barQris = 0;
    int rstBills = 0, rstItems = 0;
    double rstCash = 0, rstTransfer = 0, rstQris = 0;

    final checkedInDt = DateTime.tryParse(shift.checkedInAt);
    for (final trx in pos.todayTransactions) {
      if (parseVoidTransactionNotes(trx.notes).isVoided) continue;
      final trxDt = DateTime.tryParse(trx.createdAt);
      if (checkedInDt != null && trxDt != null && trxDt.isBefore(checkedInDt)) {
        continue;
      }

      uniqueBills++;
      int barQty = 0;
      int rstQty = 0;
      double barLineSub = 0;
      double rstLineSub = 0;

      for (final ti in trx.items) {
        final itemArea = ti.itemArea ?? trx.area;
        if (itemArea == 'roastery') {
          rstQty += ti.qty.toInt();
          rstLineSub += ti.subtotal;
        } else {
          barQty += ti.qty.toInt();
          barLineSub += ti.subtotal;
        }
      }

      final hasBar = barQty > 0;
      final hasRst = rstQty > 0;
      double barAmt = 0;
      double rstAmt = 0;

      if (hasBar && hasRst) {
        final lineSum = barLineSub + rstLineSub;
        if (lineSum > 0) {
          rstAmt = ((trx.totalAmount * rstLineSub) / lineSum).roundToDouble();
          barAmt = trx.totalAmount - rstAmt;
        } else {
          if (trx.area == 'roastery') {
            rstAmt = trx.totalAmount;
          } else {
            barAmt = trx.totalAmount;
          }
        }
        barBills++;
        rstBills++;
      } else if (hasRst || (!hasBar && trx.area == 'roastery')) {
        rstAmt = trx.totalAmount;
        rstBills++;
      } else {
        barAmt = trx.totalAmount;
        barBills++;
      }

      barItems += barQty;
      rstItems += rstQty;

      if (trx.paymentMethod == 'cash') {
        barCash += barAmt;
        rstCash += rstAmt;
      } else if (trx.paymentMethod == 'transfer') {
        barTransfer += barAmt;
        rstTransfer += rstAmt;
      } else if (trx.paymentMethod == 'qris') {
        barQris += barAmt;
        rstQris += rstAmt;
      }
    }

    final barOmzet = barCash + barTransfer + barQris;
    final rstOmzet = rstCash + rstTransfer + rstQris;
    final liveBills = uniqueBills;
    final liveItems = barItems + rstItems;
    final liveCash = barCash + rstCash;
    final liveTransfer = barTransfer + rstTransfer;
    final liveQris = barQris + rstQris;
    final liveOmzet = barOmzet + rstOmzet;
    final expectedDrawer = shift.startingCash + liveCash;
    final actualDrawer = _actualCashCtrl.text.isEmpty
        ? expectedDrawer
        : (double.tryParse(_actualCashCtrl.text) ?? 0);
    final variance = actualDrawer - expectedDrawer;

    return PopScope(
      canPop: !widget.mustSettleBeforeNewShift || _completedRecap != null,
      child: Dialog(
        backgroundColor: AppColors.cream50,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500, maxHeight: 660),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Row(
                  children: [
                    const Icon(Icons.calculate, color: AppColors.espresso900),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Settlement Closing (${shift.area.toUpperCase()})',
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w900,
                            ),
                          ),
                          Text(
                            'Kasir: ${shift.cashierName} • Check-In: ${formatDateTime(shift.checkedInAt)}',
                            style: const TextStyle(
                              fontSize: 11,
                              color: AppColors.espresso600,
                            ),
                          ),
                        ],
                      ),
                    ),
                    if (!widget.mustSettleBeforeNewShift ||
                        _completedRecap != null)
                      IconButton(
                        onPressed: () =>
                            Navigator.pop(context, _completedRecap),
                        icon: const Icon(Icons.close),
                      ),
                  ],
                ),
                const Divider(),
                if (_completedRecap != null) ...[
                  const Icon(Icons.check_circle,
                      color: AppColors.emerald, size: 46),
                  const SizedBox(height: 6),
                  const Text(
                    'Settlement Closing Berhasil!',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900),
                  ),
                  const SizedBox(height: 12),
                  const Text('1. PENJUALAN BAR (KEDAI)',
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: AppColors.amberBar)),
                  _summaryRow('BAR Bill / Item',
                      '${_completedRecap!.barSummary.bills} Bill / ${_completedRecap!.barSummary.items} Item'),
                  _summaryRow('BAR CASH / TRF / QRIS',
                      '${formatRupiah(_completedRecap!.barSummary.cash)} / ${formatRupiah(_completedRecap!.barSummary.transfer)} / ${formatRupiah(_completedRecap!.barSummary.qris)}'),
                  _summaryRow('Subtotal BAR',
                      formatRupiah(_completedRecap!.barSummary.omzet),
                      bold: true),
                  const Divider(),
                  const Text('2. PENJUALAN ROASTERY',
                      style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w900,
                          color: AppColors.terracottaRoastery)),
                  _summaryRow('ROASTERY Bill / Item',
                      '${_completedRecap!.roasterySummary.bills} Bill / ${_completedRecap!.roasterySummary.items} Item'),
                  _summaryRow('RST CASH / TRF / QRIS',
                      '${formatRupiah(_completedRecap!.roasterySummary.cash)} / ${formatRupiah(_completedRecap!.roasterySummary.transfer)} / ${formatRupiah(_completedRecap!.roasterySummary.qris)}'),
                  _summaryRow('Subtotal ROASTERY',
                      formatRupiah(_completedRecap!.roasterySummary.omzet),
                      bold: true),
                  const Divider(),
                  _summaryRow('TOTAL OMZET GABUNGAN',
                      formatRupiah(_completedRecap!.totalOmzet),
                      bold: true),
                  _summaryRow('Total CASH / TRF / QRIS',
                      '${formatRupiah(_completedRecap!.totalCash)} / ${formatRupiah(_completedRecap!.totalTransfer)} / ${formatRupiah(_completedRecap!.totalQris)}'),
                  _summaryRow('Selisih Laci Kas',
                      formatRupiah(_completedRecap!.cashVariance),
                      bold: true),
                  const SizedBox(height: 14),
                  ElevatedButton.icon(
                    onPressed: _printing
                        ? null
                        : () async {
                            setState(() => _printing = true);
                            final res = await _printer
                                .printSettlementReceipt(_completedRecap!);
                            if (!mounted) return;
                            setState(() {
                              _printing = false;
                              if (res != 'OK') _error = res;
                            });
                          },
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.amberBar,
                    ),
                    icon: const Icon(Icons.print),
                    label: Text(_printing
                        ? 'Mencetak...'
                        : 'CETAK STRUK SETTLEMENT BLUETOOTH'),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton(
                    onPressed: () => Navigator.pop(context, _completedRecap),
                    child: const Text('Selesai & Tutup'),
                  ),
                ] else ...[
                  if (widget.mustSettleBeforeNewShift)
                    Container(
                      margin: const EdgeInsets.only(bottom: 10),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.amber.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.amber.shade400),
                      ),
                      child: Text(
                        'Sesi kasir sebelumnya (${shift.cashierName}) belum di-Settlement. Lakukan Settlement Closing dulu sebelum Check-In shift baru.',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  if (pos.pendingOfflineTransactions.isNotEmpty)
                    Container(
                      margin: const EdgeInsets.only(bottom: 12),
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: Colors.orange.shade50,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: Colors.orange.shade400),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Text(
                            'Perhatian: Ada ${pos.pendingOfflineTransactions.length} transaksi offline belum tersinkron ke server. Sinkronkan terlebih dahulu agar masuk ke pembukuan Settlement di database.',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w800,
                              color: Colors.orange.shade900,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ElevatedButton.icon(
                            onPressed: pos.isSyncingOffline
                                ? null
                                : () async {
                                    final res = await pos
                                        .syncOfflineTransactions();
                                    if (mounted) {
                                      setState(() {
                                        _error = res.remainingCount > 0
                                            ? res.message
                                            : null;
                                      });
                                    }
                                  },
                            style: ElevatedButton.styleFrom(
                              backgroundColor: Colors.orange.shade800,
                              foregroundColor: Colors.white,
                            ),
                            icon: pos.isSyncingOffline
                                ? const SizedBox(
                                    width: 14,
                                    height: 14,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: Colors.white,
                                    ),
                                  )
                                : const Icon(Icons.sync, size: 16),
                            label: Text(
                              pos.isSyncingOffline
                                  ? 'Menyinkronkan...'
                                  : 'Sinkronkan ${pos.pendingOfflineTransactions.length} Transaksi Offline',
                            ),
                          ),
                        ],
                      ),
                    ),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.cream300),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        const Text('1. PENJUALAN BAR (KEDAI)',
                            style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: AppColors.amberBar)),
                        _summaryRow('Bill / Item', '$barBills Bill / $barItems Item'),
                        _summaryRow('CASH / TRF / QRIS',
                            '${formatRupiah(barCash)} / ${formatRupiah(barTransfer)} / ${formatRupiah(barQris)}'),
                        _summaryRow('Subtotal BAR', formatRupiah(barOmzet),
                            bold: true),
                        const Divider(),
                        const Text('2. PENJUALAN ROASTERY',
                            style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w900,
                                color: AppColors.terracottaRoastery)),
                        _summaryRow('Bill / Item', '$rstBills Bill / $rstItems Item'),
                        _summaryRow('CASH / TRF / QRIS',
                            '${formatRupiah(rstCash)} / ${formatRupiah(rstTransfer)} / ${formatRupiah(rstQris)}'),
                        _summaryRow('Subtotal ROASTERY', formatRupiah(rstOmzet),
                            bold: true),
                        const Divider(),
                        _summaryRow('Total Gabungan ($liveBills Bill)',
                            formatRupiah(liveOmzet),
                            bold: true),
                        _summaryRow('Kas Starting (Modal Laci)',
                            formatRupiah(shift.startingCash)),
                        _summaryRow(
                            'Total CASH (Gabungan)', formatRupiah(liveCash)),
                        _summaryRow('Total TRANSFER (Gabungan)',
                            formatRupiah(liveTransfer)),
                        _summaryRow(
                            'Total QRIS (Gabungan)', formatRupiah(liveQris)),
                        const Divider(),
                        _summaryRow('Estimasi Tunai di Laci',
                            formatRupiah(expectedDrawer),
                            bold: true),
                      ],
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _actualCashCtrl,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(
                      labelText: 'Uang Fisik Aktual di Laci Kasir (Rp) *',
                      hintText: expectedDrawer.toInt().toString(),
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Selisih Kas: ${variance >= 0 ? '+${formatRupiah(variance)}' : formatRupiah(variance)}',
                    style: TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 12,
                      color: variance == 0
                          ? AppColors.emerald
                          : variance > 0
                              ? Colors.blue.shade800
                              : AppColors.danger,
                    ),
                  ),
                  const SizedBox(height: 10),
                  TextField(
                    controller: _notesCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Catatan Closing (Opsional)',
                    ),
                  ),
                  if (_error != null) ...[
                    const SizedBox(height: 8),
                    Text(_error!,
                        style: const TextStyle(
                            color: AppColors.danger, fontSize: 12)),
                  ],
                  const SizedBox(height: 14),
                  SizedBox(
                    height: 48,
                    child: ElevatedButton.icon(
                      onPressed: _submitting
                          ? null
                          : () async {
                              setState(() {
                                _submitting = true;
                                _error = null;
                              });
                              try {
                                final recap = await context
                                    .read<PosProvider>()
                                    .performSettlement(
                                      actualDrawerCash: actualDrawer,
                                      closingNotes: _notesCtrl.text,
                                    );
                                if (!mounted) return;
                                setState(() {
                                  _completedRecap = recap;
                                  _submitting = false;
                                });
                              } catch (e) {
                                setState(() {
                                  _error = e.toString();
                                  _submitting = false;
                                });
                              }
                            },
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppColors.danger,
                      ),
                      icon: _submitting
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.lock_clock),
                      label: const Text('KONFIRMASI SETTLEMENT CLOSING'),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _summaryRow(String label, String value, {bool bold = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label,
              style: TextStyle(
                fontSize: 12,
                fontWeight: bold ? FontWeight.w900 : FontWeight.w600,
              )),
          Text(value,
              style: TextStyle(
                fontSize: bold ? 14 : 12,
                fontWeight: bold ? FontWeight.w900 : FontWeight.w700,
              )),
        ],
      ),
    );
  }
}
