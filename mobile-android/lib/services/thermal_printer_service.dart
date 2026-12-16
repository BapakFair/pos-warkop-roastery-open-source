import 'package:esc_pos_utils_plus/esc_pos_utils_plus.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:print_bluetooth_thermal/print_bluetooth_thermal.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/config.dart';
import '../models/pos_models.dart';

class ThermalPrinterService {
  static const _prefMacKey = 'kopi_rahayu_printer_mac';
  static const _prefNameKey = 'kopi_rahayu_printer_name';
  static const _prefPaperKey = 'kopi_rahayu_printer_paper'; // 58 or 80

  Future<bool> requestBluetoothPermissions() async {
    final statuses = await [
      Permission.bluetoothConnect,
      Permission.bluetoothScan,
      Permission.locationWhenInUse,
    ].request();

    return statuses.values.any((s) => s.isGranted) ||
        await PrintBluetoothThermal.bluetoothEnabled;
  }

  Future<List<BluetoothInfo>> getPairedPrinters() async {
    await requestBluetoothPermissions();
    final enabled = await PrintBluetoothThermal.bluetoothEnabled;
    if (!enabled) return [];
    return await PrintBluetoothThermal.pairedBluetooths;
  }

  Future<bool> connectPrinter(String macAddress, String name) async {
    await requestBluetoothPermissions();
    final connected =
        await PrintBluetoothThermal.connect(macPrinterAddress: macAddress);
    if (connected) {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_prefMacKey, macAddress);
      await prefs.setString(_prefNameKey, name);
    }
    return connected;
  }

  Future<void> disconnectPrinter() async {
    await PrintBluetoothThermal.disconnect;
  }

  Future<bool> isConnected() async {
    return await PrintBluetoothThermal.connectionStatus;
  }

  Future<Map<String, String>> getSavedPrinter() async {
    final prefs = await SharedPreferences.getInstance();
    return {
      'mac': prefs.getString(_prefMacKey) ?? '',
      'name': prefs.getString(_prefNameKey) ?? '',
      'paper': (prefs.getInt(_prefPaperKey) ?? 58).toString(),
    };
  }

  Future<void> savePaperSize(int mm) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_prefPaperKey, mm);
  }

  Future<String> printReceipt(TransactionModel trx) async {
    bool connected = await PrintBluetoothThermal.connectionStatus;
    if (!connected) {
      final saved = await getSavedPrinter();
      if (saved['mac'] != null && saved['mac']!.isNotEmpty) {
        connected = await PrintBluetoothThermal.connect(
          macPrinterAddress: saved['mac']!,
        );
      }
    }

    if (!connected) {
      return 'Printer Bluetooth belum terhubung. Hubungkan printer di menu ikon Printer terlebih dahulu.';
    }

    final prefs = await SharedPreferences.getInstance();
    final paperMm = prefs.getInt(_prefPaperKey) ?? 58;
    final profile = await CapabilityProfile.load();
    final generator = Generator(
      paperMm == 80 ? PaperSize.mm80 : PaperSize.mm58,
      profile,
    );

    final List<int> bytes = [];
    final voidMeta = parseVoidTransactionNotes(trx.notes);

    // Header Toko
    bytes.addAll(generator.text(
      'KOPI RAHAYU',
      styles: const PosStyles(
        align: PosAlign.center,
        bold: true,
        height: PosTextSize.size2,
        width: PosTextSize.size2,
      ),
    ));
    bytes.addAll(generator.text(
      trx.area == 'bar'
          ? 'KEDAI KOPI (AREA BAR)'
          : 'ROASTERY & BIJI KOPI',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    if (voidMeta.isVoided) {
      bytes.addAll(generator.text(
        '*** TRANSAKSI VOID / BATAL ***',
        styles: const PosStyles(align: PosAlign.center, bold: true),
      ));
    }
    bytes.addAll(generator.hr());

    // Metadata Transaksi
    bytes.addAll(generator.text('No    : ${trx.invoiceNumber}'));
    bytes.addAll(generator.text('Waktu : ${formatDateTime(trx.createdAt)}'));
    bytes.addAll(generator.text('Kasir : ${trx.cashierName}'));
    bytes.addAll(generator.text('Cust  : ${trx.customerName}'));
    bytes.addAll(generator.text('Tipe  : ${trx.orderType.toUpperCase()}'));
    bytes.addAll(generator.hr());

    // Daftar Item
    for (final item in trx.items) {
      bytes.addAll(generator.text(
        item.itemName,
        styles: const PosStyles(bold: true),
      ));
      bytes.addAll(generator.row([
        PosColumn(
          text:
              '${item.qty.toInt()}x ${item.unitName} @${formatNumber(item.unitPrice)}',
          width: 7,
        ),
        PosColumn(
          text: formatNumber(item.subtotal),
          width: 5,
          styles: const PosStyles(align: PosAlign.right, bold: true),
        ),
      ]));
      if (item.itemNotes.isNotEmpty) {
        bytes.addAll(generator.text('  * ${item.itemNotes}'));
      }
    }

    bytes.addAll(generator.hr());

    // Ringkasan Total
    bytes.addAll(generator.row([
      PosColumn(text: 'Subtotal', width: 6),
      PosColumn(
        text: formatRupiah(trx.subtotal),
        width: 6,
        styles: const PosStyles(align: PosAlign.right),
      ),
    ]));

    if (trx.discount > 0) {
      bytes.addAll(generator.row([
        PosColumn(text: 'Diskon', width: 6),
        PosColumn(
          text: '-${formatRupiah(trx.discount)}',
          width: 6,
          styles: const PosStyles(align: PosAlign.right),
        ),
      ]));
    }

    bytes.addAll(generator.row([
      PosColumn(
        text: 'TOTAL',
        width: 5,
        styles: const PosStyles(bold: true, height: PosTextSize.size2),
      ),
      PosColumn(
        text: formatRupiah(trx.totalAmount),
        width: 7,
        styles: const PosStyles(
          align: PosAlign.right,
          bold: true,
          height: PosTextSize.size2,
        ),
      ),
    ]));

    bytes.addAll(generator.row([
      PosColumn(text: 'Bayar (${trx.paymentMethod.toUpperCase()})', width: 7),
      PosColumn(
        text: formatRupiah(trx.amountPaid),
        width: 5,
        styles: const PosStyles(align: PosAlign.right),
      ),
    ]));

    bytes.addAll(generator.row([
      PosColumn(text: 'Kembalian', width: 6),
      PosColumn(
        text: formatRupiah(trx.changeAmount),
        width: 6,
        styles: const PosStyles(align: PosAlign.right, bold: true),
      ),
    ]));

    bytes.addAll(generator.hr());
    bytes.addAll(generator.text(
      'Terima Kasih Telah Ngopi di',
      styles: const PosStyles(align: PosAlign.center),
    ));
    bytes.addAll(generator.text(
      'KOPI RAHAYU',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.feed(3));

    final ok = await PrintBluetoothThermal.writeBytes(bytes);
    return ok ? 'OK' : 'Gagal mengirim data cetak ke printer Bluetooth.';
  }

  /// Cetak 2x otomatis saat pembayaran: 1) Nota Pelanggan + 2) Product List / Tiket Produksi Bar (Auto-Delta)
  Future<String> printReceiptAndBarOrder(TransactionModel trx) async {
    final firstRes = await printReceipt(trx);
    if (firstRes != 'OK') return firstRes;
    if (trx.unprintedBarItems != null && trx.unprintedBarItems!.isEmpty) {
      return 'OK_NOTA_ONLY';
    }
    await Future.delayed(const Duration(milliseconds: 650));
    return await printBarProductionTicket(trx);
  }

  /// Cetakan ke-2: Product List Pesanan untuk Bar Produksi (Auto-Delta atau Reprint)
  Future<String> printBarProductionTicket(
    TransactionModel trx, {
    bool forceAll = false,
  }) async {
    bool connected = await PrintBluetoothThermal.connectionStatus;
    if (!connected) {
      final saved = await getSavedPrinter();
      if (saved['mac'] != null && saved['mac']!.isNotEmpty) {
        connected = await PrintBluetoothThermal.connect(
          macPrinterAddress: saved['mac']!,
        );
      }
    }
    if (!connected) {
      return 'Printer Bluetooth belum terhubung.';
    }

    final prefs = await SharedPreferences.getInstance();
    final paperMm = prefs.getInt(_prefPaperKey) ?? 58;
    final profile = await CapabilityProfile.load();
    final generator = Generator(
      paperMm == 80 ? PaperSize.mm80 : PaperSize.mm58,
      profile,
    );

    final itemsToPrint = forceAll
        ? trx.items
        : (trx.unprintedBarItems != null && trx.unprintedBarItems!.isNotEmpty
            ? trx.unprintedBarItems!
            : trx.items);
    final isDelta = !forceAll &&
        trx.unprintedBarItems != null &&
        trx.unprintedBarItems!.isNotEmpty;
    final headerTitle = forceAll &&
            trx.unprintedBarItems != null &&
            trx.unprintedBarItems!.isEmpty
        ? 'REPRINT ORDER BAR'
        : isDelta
            ? 'TAMBAHAN ORDER BAR'
            : 'ORDER LIST BAR';

    String safeAscii(String input) =>
        input.replaceAll(RegExp(r'[^\x20-\x7E]'), '-');

    final List<int> bytes = [];
    bytes.addAll(generator.text(
      headerTitle,
      styles: const PosStyles(
        align: PosAlign.center,
        bold: true,
        height: PosTextSize.size2,
        width: PosTextSize.size2,
      ),
    ));
    bytes.addAll(generator.text(
      '#${safeAscii(trx.invoiceNumber)} - ${trx.orderType.toUpperCase()}',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.hr());
    bytes.addAll(generator.text('Cust  : ${safeAscii(trx.customerName)}',
        styles: const PosStyles(bold: true)));
    bytes.addAll(generator.text('Kasir : ${safeAscii(trx.cashierName)}'));
    bytes.addAll(generator.text('Waktu : ${safeAscii(formatDateTime(trx.createdAt))}'));
    bytes.addAll(generator.hr());

    int totalQty = 0;
    for (final item in itemsToPrint) {
      totalQty += item.qty.toInt();
      bytes.addAll(generator.text(
        '[ ${item.qty.toInt()}x ] ${safeAscii(item.itemName)}',
        styles: const PosStyles(bold: true, height: PosTextSize.size2),
      ));
      bytes.addAll(generator.text('   Satuan: ${safeAscii(item.unitName)}'));
      if (item.itemNotes.isNotEmpty) {
        bytes.addAll(generator.text(
          '   >> ${safeAscii(item.itemNotes)}',
          styles: const PosStyles(bold: true),
        ));
      }
    }

    if (trx.notes.isNotEmpty) {
      bytes.addAll(generator.hr());
      bytes.addAll(generator.text('CATATAN: ${trx.notes}',
          styles: const PosStyles(bold: true)));
    }

    bytes.addAll(generator.hr());
    bytes.addAll(generator.text(
      'TOTAL PRODUKSI: $totalQty ITEM',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.feed(3));

    final ok = await PrintBluetoothThermal.writeBytes(bytes);
    return ok ? 'OK' : 'Gagal mencetak Order List Bar.';
  }

  /// Cetak Product List dari Open Bill (Auto-Delta tambahan baru atau Reprint manual)
  Future<String> printOpenBillProductList(
    SavedOpenBillModel bill,
    String cashierName, {
    List<Map<String, dynamic>>? customLines,
    bool isAdditional = false,
    bool isReprint = false,
  }) async {
    try {
      await requestBluetoothPermissions();
      bool connected = await PrintBluetoothThermal.connectionStatus;
      if (!connected) {
        final saved = await getSavedPrinter();
        if (saved['mac'] != null && saved['mac']!.isNotEmpty) {
          connected = await PrintBluetoothThermal.connect(
            macPrinterAddress: saved['mac']!,
          );
        }
      }
      if (!connected) {
        return 'Printer Bluetooth belum terhubung. Ketuk "Atur Printer" untuk menghubungkan.';
      }

      final linesToPrint = customLines ?? bill.deltaRawLines;
      if (linesToPrint.isEmpty) {
        return 'Semua item di Open Bill ini sudah pernah dicetak ke Bar.';
      }

      final prefs = await SharedPreferences.getInstance();
      final paperMm = prefs.getInt(_prefPaperKey) ?? 58;
      final profile = await CapabilityProfile.load();
      final generator = Generator(
        paperMm == 80 ? PaperSize.mm80 : PaperSize.mm58,
        profile,
      );

      String safeAscii(String input) =>
          input.replaceAll(RegExp(r'[^\x20-\x7E]'), '-');

      final headerTitle = isReprint
          ? '*** REPRINT ORDER BAR ***'
          : isAdditional
              ? '*** TAMBAHAN ORDER ***'
              : 'OPEN BILL - ORDER BAR';

      final List<int> bytes = [];
      bytes.addAll(generator.text(
        headerTitle,
        styles: const PosStyles(align: PosAlign.center, bold: true),
      ));
      bytes.addAll(generator.text(
        'BELUM LUNAS',
        styles: const PosStyles(align: PosAlign.center, bold: true),
      ));
      bytes.addAll(generator.hr());
      bytes.addAll(generator.text('Bill  : ${safeAscii(bill.billLabel)}',
          styles: const PosStyles(bold: true)));
      bytes.addAll(generator.text('Tipe  : ${bill.orderType.toUpperCase()}'));
      bytes.addAll(generator.text('Kasir : ${safeAscii(cashierName)}'));
      bytes.addAll(generator.text('Waktu : ${safeAscii(formatDateTime(bill.savedAt))}'));
      bytes.addAll(generator.hr());

      int totalQty = 0;
      for (final raw in linesToPrint) {
        final qty = (raw['qty'] as num?)?.toInt() ?? 1;
        totalQty += qty;
        final name = safeAscii((raw['item_name'] ?? 'Item').toString());
        final unit = safeAscii((raw['unit_name'] ?? 'pcs').toString());
        final notes = safeAscii((raw['item_notes'] ?? '').toString());
        final addons = safeAscii(((raw['addons'] as List?) ?? [])
            .map((e) => (e['name'] ?? '').toString())
            .where((s) => s.isNotEmpty)
            .join(', '));

        bytes.addAll(generator.text(
          '[ ${qty}x ] $name',
          styles: const PosStyles(bold: true, height: PosTextSize.size2),
        ));
        bytes.addAll(generator.text('   Satuan: $unit'));
        if (addons.isNotEmpty) {
          bytes.addAll(generator.text('   + Add-On: $addons',
              styles: const PosStyles(bold: true)));
        }
        if (notes.isNotEmpty) {
          bytes.addAll(generator.text('   >> $notes'));
        }
      }

      bytes.addAll(generator.hr());
      bytes.addAll(generator.text(
        'TOTAL PRODUKSI: $totalQty ITEM',
        styles: const PosStyles(align: PosAlign.center, bold: true),
      ));
      bytes.addAll(generator.feed(3));

      final ok = await PrintBluetoothThermal.writeBytes(bytes);
      return ok ? 'OK' : 'Gagal mengirim data cetak ke printer Bluetooth.';
    } catch (e) {
      return 'Gagal mencetak: $e';
    }
  }

  /// Cetak Struk Settlement Closing Kasir
  Future<String> printSettlementReceipt(SettlementRecapModel recap) async {
    bool connected = await PrintBluetoothThermal.connectionStatus;
    if (!connected) {
      final saved = await getSavedPrinter();
      if (saved['mac'] != null && saved['mac']!.isNotEmpty) {
        connected = await PrintBluetoothThermal.connect(
          macPrinterAddress: saved['mac']!,
        );
      }
    }
    if (!connected) {
      return 'Printer Bluetooth belum terhubung.';
    }

    final prefs = await SharedPreferences.getInstance();
    final paperMm = prefs.getInt(_prefPaperKey) ?? 58;
    final profile = await CapabilityProfile.load();
    final generator = Generator(
      paperMm == 80 ? PaperSize.mm80 : PaperSize.mm58,
      profile,
    );

    String safeAscii(String input) =>
        input.replaceAll(RegExp(r'[^\x20-\x7E]'), '-');

    final List<int> bytes = [];
    bytes.addAll(generator.text(
      'KOPI RAHAYU',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.text(
      'SETTLEMENT CLOSING HARIAN',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.text(
      '(BAR & ROASTERY)',
      styles: const PosStyles(align: PosAlign.center, bold: true),
    ));
    bytes.addAll(generator.hr());
    bytes.addAll(generator.text('Kasir   : ${safeAscii(recap.cashierName)}'));
    bytes.addAll(
        generator.text('CheckIn : ${safeAscii(formatDateTime(recap.checkedInAt))}'));
    bytes.addAll(
        generator.text('Closing : ${safeAscii(formatDateTime(recap.closedAt))}'));

    // BAGIAN 1: PENJUALAN BAR (KEDAI)
    bytes.addAll(generator.hr());
    bytes.addAll(generator.text(
      '[1. PENJUALAN BAR (KEDAI)]',
      styles: const PosStyles(bold: true),
    ));
    bytes.addAll(generator.text(
        'Bill/Item : ${recap.barSummary.bills} bill / ${recap.barSummary.items} item'));
    bytes.addAll(
        generator.text('CASH      : ${formatRupiah(recap.barSummary.cash)}'));
    bytes.addAll(generator
        .text('TRANSFER  : ${formatRupiah(recap.barSummary.transfer)}'));
    bytes.addAll(
        generator.text('QRIS      : ${formatRupiah(recap.barSummary.qris)}'));
    bytes.addAll(generator.text(
      'Sub. BAR  : ${formatRupiah(recap.barSummary.omzet)}',
      styles: const PosStyles(bold: true),
    ));

    // BAGIAN 2: PENJUALAN ROASTERY
    bytes.addAll(generator.hr());
    bytes.addAll(generator.text(
      '[2. PENJUALAN ROASTERY]',
      styles: const PosStyles(bold: true),
    ));
    bytes.addAll(generator.text(
        'Bill/Item : ${recap.roasterySummary.bills} bill / ${recap.roasterySummary.items} item'));
    bytes.addAll(generator
        .text('CASH      : ${formatRupiah(recap.roasterySummary.cash)}'));
    bytes.addAll(generator
        .text('TRANSFER  : ${formatRupiah(recap.roasterySummary.transfer)}'));
    bytes.addAll(generator
        .text('QRIS      : ${formatRupiah(recap.roasterySummary.qris)}'));
    bytes.addAll(generator.text(
      'Sub. RST  : ${formatRupiah(recap.roasterySummary.omzet)}',
      styles: const PosStyles(bold: true),
    ));

    // TOTAL GABUNGAN HARIAN
    bytes.addAll(generator.hr());
    bytes.addAll(generator.text(
      '[TOTAL GABUNGAN HARIAN]',
      styles: const PosStyles(bold: true),
    ));
    bytes.addAll(generator
        .text('Total Bill  : ${recap.totalBills} transaksi (${recap.totalItems} item)'));
    bytes.addAll(
        generator.text('Total CASH  : ${formatRupiah(recap.totalCash)}'));
    bytes.addAll(
        generator.text('Total TRF   : ${formatRupiah(recap.totalTransfer)}'));
    bytes.addAll(
        generator.text('Total QRIS  : ${formatRupiah(recap.totalQris)}'));
    bytes.addAll(generator.text(
      'TOTAL OMZET : ${formatRupiah(recap.totalOmzet)}',
      styles: const PosStyles(bold: true),
    ));

    // REKONSILIASI LACI KAS
    bytes.addAll(generator.hr());
    bytes.addAll(
        generator.text('Kas Starting : ${formatRupiah(recap.startingCash)}'));
    bytes.addAll(generator
        .text('Est. Laci    : ${formatRupiah(recap.expectedDrawerCash)}'));
    bytes.addAll(generator
        .text('Aktual Laci  : ${formatRupiah(recap.actualDrawerCash)}'));
    bytes.addAll(generator.text(
      'Selisih Kas  : ${formatRupiah(recap.cashVariance)}',
      styles: const PosStyles(bold: true),
    ));
    if (recap.closingNotes.isNotEmpty) {
      bytes.addAll(generator.hr());
      bytes.addAll(generator.text('Catatan: ${safeAscii(recap.closingNotes)}'));
    }
    bytes.addAll(generator.feed(3));

    final ok = await PrintBluetoothThermal.writeBytes(bytes);
    return ok ? 'OK' : 'Gagal mencetak Struk Settlement.';
  }
}
