import 'package:flutter/material.dart';
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import '../core/theme.dart';
import '../services/thermal_printer_service.dart';

class PrinterSettingsDialog extends StatefulWidget {
  const PrinterSettingsDialog({super.key});

  @override
  State<PrinterSettingsDialog> createState() => _PrinterSettingsDialogState();
}

class _PrinterSettingsDialogState extends State<PrinterSettingsDialog> {
  final _printer = ThermalPrinterService();
  List<BluetoothInfo> _devices = [];
  bool _loading = true;
  bool _connected = false;
  String _savedName = '';
  String _savedMac = '';
  int _paperMm = 58;
  String? _statusMsg;

  @override
  void initState() {
    super.initState();
    _init();
  }

  Future<void> _init() async {
    setState(() => _loading = true);
    final saved = await _printer.getSavedPrinter();
    final conn = await _printer.isConnected();
    final list = await _printer.getPairedPrinters();
    if (!mounted) return;
    setState(() {
      _savedMac = saved['mac'] ?? '';
      _savedName = saved['name'] ?? '';
      _paperMm = int.tryParse(saved['paper'] ?? '58') ?? 58;
      _connected = conn;
      _devices = list;
      _loading = false;
    });
  }

  Future<void> _connect(BluetoothInfo info) async {
    setState(() {
      _loading = true;
      _statusMsg = 'Menghubungkan ke ${info.name}...';
    });
    final ok = await _printer.connectPrinter(info.macAdress, info.name);
    if (!mounted) return;
    setState(() {
      _connected = ok;
      if (ok) {
        _savedMac = info.macAdress;
        _savedName = info.name;
        _statusMsg = 'Terhubung ke ${info.name}';
      } else {
        _statusMsg = 'Gagal terhubung ke ${info.name}. Pastikan printer menyala.';
      }
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: AppColors.cream50,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460, maxHeight: 560),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  const Icon(Icons.print, color: AppColors.espresso900),
                  const SizedBox(width: 10),
                  const Expanded(
                    child: Text(
                      'Printer Thermal Bluetooth (ESC/POS)',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                        color: AppColors.espresso950,
                      ),
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(context),
                    icon: const Icon(Icons.close),
                  ),
                ],
              ),
              const Divider(),
              // Ukuran Kertas 58mm / 80mm
              Row(
                children: [
                  const Text(
                    'Lebar Kertas:',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  const SizedBox(width: 12),
                  ChoiceChip(
                    label: const Text('58 mm'),
                    selected: _paperMm == 58,
                    onSelected: (_) async {
                      await _printer.savePaperSize(58);
                      setState(() => _paperMm = 58);
                    },
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    label: const Text('80 mm'),
                    selected: _paperMm == 80,
                    onSelected: (_) async {
                      await _printer.savePaperSize(80);
                      setState(() => _paperMm = 80);
                    },
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Container(
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: _connected ? Colors.green.shade50 : AppColors.cream100,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(
                    color: _connected ? Colors.green.shade300 : AppColors.cream300,
                  ),
                ),
                child: Text(
                  _connected
                      ? 'Terhubung: ${_savedName.isNotEmpty ? _savedName : _savedMac}'
                      : (_statusMsg ??
                          'Belum terhubung. Pastikan printer sudah di-pair di Pengaturan Bluetooth Android.'),
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: _connected
                        ? Colors.green.shade900
                        : AppColors.espresso700,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'Perangkat Bluetooth Ter-pair:',
                    style: TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
                  ),
                  TextButton.icon(
                    onPressed: _init,
                    icon: const Icon(Icons.refresh, size: 16),
                    label: const Text('Scan Ulang'),
                  ),
                ],
              ),
              Expanded(
                child: _loading
                    ? const Center(child: CircularProgressIndicator())
                    : _devices.isEmpty
                        ? const Center(
                            child: Text(
                              'Tidak ada perangkat Bluetooth ter-pair.\nPair printer thermal di Pengaturan Android terlebih dahulu.',
                              textAlign: TextAlign.center,
                              style: TextStyle(
                                fontSize: 12,
                                color: AppColors.espresso600,
                              ),
                            ),
                          )
                        : ListView.separated(
                            itemCount: _devices.length,
                            separatorBuilder: (_, __) =>
                                const SizedBox(height: 8),
                            itemBuilder: (_, idx) {
                              final dev = _devices[idx];
                              final isCurrent =
                                  _connected && dev.macAdress == _savedMac;
                              return ListTile(
                                shape: RoundedRectangleBorder(
                                  borderRadius: BorderRadius.circular(12),
                                  side: BorderSide(
                                    color: isCurrent
                                        ? AppColors.emerald
                                        : AppColors.cream300,
                                  ),
                                ),
                                tileColor: Colors.white,
                                leading: Icon(
                                  Icons.bluetooth,
                                  color: isCurrent
                                      ? AppColors.emerald
                                      : AppColors.espresso700,
                                ),
                                title: Text(
                                  dev.name,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13,
                                  ),
                                ),
                                subtitle: Text(
                                  dev.macAdress,
                                  style: const TextStyle(fontSize: 11),
                                ),
                                trailing: ElevatedButton(
                                  onPressed: () => _connect(dev),
                                  style: ElevatedButton.styleFrom(
                                    backgroundColor: isCurrent
                                        ? AppColors.emerald
                                        : AppColors.espresso900,
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 12, vertical: 8),
                                  ),
                                  child: Text(
                                    isCurrent ? 'Terhubung' : 'Hubungkan',
                                    style: const TextStyle(fontSize: 11),
                                  ),
                                ),
                              );
                            },
                          ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
