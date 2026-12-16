import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../core/config.dart';
import '../core/theme.dart';
import '../providers/pos_provider.dart';

class RoastingServiceView extends StatefulWidget {
  final void Function(String message) onSuccess;
  const RoastingServiceView({super.key, required this.onSuccess});

  @override
  State<RoastingServiceView> createState() => _RoastingServiceViewState();
}

class _RoastingServiceViewState extends State<RoastingServiceView> {
  final _roasterCtrl = TextEditingController();
  final _customerCtrl = TextEditingController();
  final _greenBeanCtrl = TextEditingController();
  final _greenWeightCtrl = TextEditingController(text: '1000');
  final _roastedWeightCtrl = TextEditingController(text: '840');
  final _densityCtrl = TextEditingController();
  final _moistureCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();

  int _batchCount = 1;
  String _roastLevel = 'Medium';
  String _paymentMethod = 'cash';
  bool _recordToPos = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _roasterCtrl.dispose();
    _customerCtrl.dispose();
    _greenBeanCtrl.dispose();
    _greenWeightCtrl.dispose();
    _roastedWeightCtrl.dispose();
    _densityCtrl.dispose();
    _moistureCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  double get _weightLoss {
    final g = double.tryParse(_greenWeightCtrl.text) ?? 0;
    final r = double.tryParse(_roastedWeightCtrl.text) ?? 0;
    if (g <= 0 || r <= 0 || r > g) return 0;
    return ((g - r) / g) * 100;
  }

  Future<void> _submit() async {
    final roaster = _roasterCtrl.text.trim();
    final greenName = _greenBeanCtrl.text.trim();
    final gWeight = double.tryParse(_greenWeightCtrl.text) ?? 0;
    final rWeight = double.tryParse(_roastedWeightCtrl.text) ?? 0;

    if (roaster.isEmpty) {
      setState(() => _error = 'Nama Roaster bertugas wajib diisi.');
      return;
    }
    if (greenName.isEmpty) {
      setState(() => _error = 'Jenis Green Bean wajib diisi.');
      return;
    }
    if (gWeight <= 0 || rWeight <= 0 || rWeight > gWeight) {
      setState(() => _error =
          'Berat Green Bean & Roasted Bean harus valid (Roasted <= Green).');
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final pos = context.read<PosProvider>();
      final msg = await pos.submitJasaRoasting(
        roasterName: roaster,
        customerName: _customerCtrl.text.trim(),
        greenBeanName: greenName,
        greenWeightGram: gWeight,
        roastedWeightGram: rWeight,
        densityGL: double.tryParse(_densityCtrl.text),
        moisturePct: double.tryParse(_moistureCtrl.text),
        roastLevel: _roastLevel,
        batchCount: _batchCount,
        paymentMethod: _paymentMethod,
        recordToPosIncome: _recordToPos,
        notes: _notesCtrl.text.trim(),
      );
      if (!mounted) return;
      _customerCtrl.clear();
      _greenBeanCtrl.clear();
      _notesCtrl.clear();
      setState(() {
        _batchCount = 1;
        _submitting = false;
      });
      widget.onSuccess(msg);
    } catch (e) {
      setState(() {
        _error = e.toString().replaceAll('Exception: ', '');
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final pos = context.watch<PosProvider>();
    final isWide = MediaQuery.of(context).size.width >= 900;

    // Rekap Fee per Roaster
    final Map<String, Map<String, num>> roasterSummary = {};
    for (final b in pos.roastingBatches) {
      final key = b.roasterName.trim().isEmpty ? 'Roaster' : b.roasterName.trim();
      roasterSummary.putIfAbsent(
        key,
        () => {'batches': 0, 'fee': 0, 'green': 0},
      );
      roasterSummary[key]!['batches'] =
          (roasterSummary[key]!['batches'] ?? 0) + b.batchCount;
      roasterSummary[key]!['fee'] =
          (roasterSummary[key]!['fee'] ?? 0) + b.totalRoasterFee;
      roasterSummary[key]!['green'] =
          (roasterSummary[key]!['green'] ?? 0) + b.greenWeightGram;
    }

    final formCard = Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(10),
                  decoration: BoxDecoration(
                    color: AppColors.terracottaRoastery,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: const Icon(Icons.local_fire_department,
                      color: Colors.white),
                ),
                const SizedBox(width: 12),
                const Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Input Jasa Roasting (Rp 50.000 / Batch)',
                        style: TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 15,
                          color: AppColors.espresso950,
                        ),
                      ),
                      Text(
                        'Fee Roaster otomatis Rp 10.000 / batch • Tersinkron ke Web & Laporan',
                        style: TextStyle(
                          fontSize: 11,
                          color: AppColors.espresso600,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_error != null)
              Container(
                margin: const EdgeInsets.only(bottom: 12),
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
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _roasterCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Nama Roaster Bertugas *',
                      hintText: 'Contoh: Mas Budi',
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _customerCtrl,
                    decoration: const InputDecoration(
                      labelText: 'Nama Pelanggan',
                      hintText: 'Contoh: Kedai Kopi X',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _greenBeanCtrl,
              decoration: const InputDecoration(
                labelText: 'Jenis / Varietas Green Bean *',
                hintText: 'Contoh: Arabika Flores Natural / Robusta Nusantara',
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _greenWeightCtrl,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      labelText: 'Berat Green Bean (gr) *',
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _roastedWeightCtrl,
                    keyboardType: TextInputType.number,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(
                      labelText: 'Berat Roasted Bean (gr) *',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _densityCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Density (g/L)',
                      hintText: '710',
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: TextField(
                    controller: _moistureCtrl,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Kadar Air (%)',
                      hintText: '11.5',
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: DropdownButtonFormField<String>(
                    value: _roastLevel,
                    decoration: const InputDecoration(labelText: 'Roast Level'),
                    items: const [
                      DropdownMenuItem(value: 'Light', child: Text('Light')),
                      DropdownMenuItem(
                          value: 'Light-Medium', child: Text('Light-Medium')),
                      DropdownMenuItem(value: 'Medium', child: Text('Medium')),
                      DropdownMenuItem(
                          value: 'Medium-Dark', child: Text('Medium-Dark')),
                      DropdownMenuItem(value: 'Dark', child: Text('Dark')),
                    ],
                    onChanged: (v) =>
                        setState(() => _roastLevel = v ?? 'Medium'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            // Jumlah Batch & Kalkulasi Biaya
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: AppColors.cream100,
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.cream300),
              ),
              child: Column(
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Jumlah Batch:',
                        style: TextStyle(fontWeight: FontWeight.w800),
                      ),
                      Row(
                        children: [
                          IconButton.filledTonal(
                            onPressed: _batchCount > 1
                                ? () => setState(() => _batchCount--)
                                : null,
                            icon: const Icon(Icons.remove),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 14),
                            child: Text(
                              '$_batchCount Batch',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                          IconButton.filled(
                            onPressed: () => setState(() => _batchCount++),
                            style: IconButton.styleFrom(
                              backgroundColor: AppColors.terracottaRoastery,
                            ),
                            icon: const Icon(Icons.add, color: Colors.white),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const Divider(),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Susut: ${_weightLoss.toStringAsFixed(1)}%',
                          style: const TextStyle(
                              fontWeight: FontWeight.w700, fontSize: 12)),
                      Text(
                        'Fee Roaster: ${formatRupiah(_batchCount * 10000)}',
                        style: const TextStyle(
                          fontWeight: FontWeight.w800,
                          fontSize: 12,
                          color: AppColors.emerald,
                        ),
                      ),
                      Text(
                        'Biaya Jasa: ${formatRupiah(_batchCount * 50000)}',
                        style: const TextStyle(
                          fontWeight: FontWeight.w900,
                          fontSize: 13,
                          color: AppColors.terracottaRoastery,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: _recordToPos,
                    onChanged: (v) => setState(() => _recordToPos = v ?? true),
                    title: const Text(
                      'Catat otomatis ke Omzet POS Roastery',
                      style:
                          TextStyle(fontSize: 12, fontWeight: FontWeight.w700),
                    ),
                  ),
                ),
                SizedBox(
                  width: 130,
                  child: DropdownButtonFormField<String>(
                    value: _paymentMethod,
                    decoration: const InputDecoration(labelText: 'Bayar'),
                    items: const [
                      DropdownMenuItem(value: 'cash', child: Text('CASH')),
                      DropdownMenuItem(value: 'qris', child: Text('QRIS')),
                      DropdownMenuItem(
                          value: 'transfer', child: Text('TRANSFER')),
                    ],
                    onChanged: (v) =>
                        setState(() => _paymentMethod = v ?? 'cash'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _notesCtrl,
              decoration: const InputDecoration(
                labelText: 'Catatan Roasting (Opsional)',
              ),
            ),
            const SizedBox(height: 14),
            SizedBox(
              height: 48,
              child: ElevatedButton.icon(
                onPressed: _submitting ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.terracottaRoastery,
                ),
                icon: _submitting
                    ? const SizedBox(
                        width: 18,
                        height: 18,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          color: Colors.white,
                        ),
                      )
                    : const Icon(Icons.local_fire_department),
                label: const Text('SIMPAN ORDER JASA ROASTING'),
              ),
            ),
          ],
        ),
      ),
    );

    final logCard = Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Rekap Fee Roaster & Riwayat Batch',
              style: TextStyle(
                fontWeight: FontWeight.w900,
                fontSize: 15,
                color: AppColors.espresso950,
              ),
            ),
            const SizedBox(height: 10),
            if (roasterSummary.isNotEmpty)
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: roasterSummary.entries.map((entry) {
                  return Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: AppColors.cream100,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.cream300),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          entry.key,
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 13,
                          ),
                        ),
                        Text(
                          '${entry.value['batches']} Batch • Fee: ${formatRupiah(entry.value['fee'] ?? 0)}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w800,
                            fontSize: 11,
                            color: AppColors.emerald,
                          ),
                        ),
                      ],
                    ),
                  );
                }).toList(),
              ),
            const SizedBox(height: 12),
            const Divider(),
            if (pos.roastingBatches.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(
                  child: Text('Belum ada catatan batch roasting.'),
                ),
              )
            else
              ListView.separated(
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                itemCount: pos.roastingBatches.length.clamp(0, 20),
                separatorBuilder: (_, __) => const Divider(height: 12),
                itemBuilder: (_, idx) {
                  final b = pos.roastingBatches[idx];
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    title: Text(
                      '${b.batchCode} • ${b.greenBeanName}',
                      style: const TextStyle(
                          fontWeight: FontWeight.w800, fontSize: 13),
                    ),
                    subtitle: Text(
                      'Roaster: ${b.roasterName} (${b.batchCount} batch) • ${formatNumber(b.greenWeightGram)}gr → ${formatNumber(b.roastedWeightGram)}gr (Susut ${b.weightLossPct}%)\n${formatDateTime(b.createdAt)}',
                      style: const TextStyle(fontSize: 11),
                    ),
                    trailing: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        Text(
                          formatRupiah(b.totalServiceFee),
                          style: const TextStyle(
                            fontWeight: FontWeight.w900,
                            fontSize: 12,
                          ),
                        ),
                        Text(
                          'Fee ${formatRupiah(b.totalRoasterFee)}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 10,
                            color: AppColors.emerald,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
          ],
        ),
      ),
    );

    return SingleChildScrollView(
      padding: const EdgeInsets.all(14),
      child: isWide
          ? Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(flex: 5, child: formCard),
                const SizedBox(width: 14),
                Expanded(flex: 5, child: logCard),
              ],
            )
          : Column(
              children: [
                formCard,
                const SizedBox(height: 14),
                logCard,
              ],
            ),
    );
  }
}
