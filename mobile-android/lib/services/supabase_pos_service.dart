import 'dart:convert';
import 'dart:math';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../core/config.dart';
import '../models/pos_models.dart';

class SupabasePosService {
  static const loggedInFlagPrefKey = 'pos_warkop_logged_in_v1';
  static const _reconnectCredPrefKey = 'pos_warkop_pos_reconnect_v1';
  final SupabaseClient _client = Supabase.instance.client;

  User? get currentUser => _client.auth.currentUser;

  /// Menjaga sesi tablet kasir tetap hidup setelah tablet idle/sleep lama atau
  /// saat refresh token ter-rotasi oleh login di perangkat lain.
  Future<bool> ensureValidSession({bool forceRefresh = false}) async {
    try {
      final session = _client.auth.currentSession;
      if (session != null) {
        final nowSec = DateTime.now().millisecondsSinceEpoch ~/ 1000;
        final expSec = session.expiresAt ?? 0;
        final needsRefresh =
            forceRefresh || session.isExpired || (expSec - nowSec) < 300;
        if (!needsRefresh) {
          return true;
        }
        try {
          final res = await _client.auth
              .refreshSession()
              .timeout(const Duration(seconds: 8));
          if (res.session != null) return true;
        } on AuthException {
          // Refresh token sudah kedaluwarsa / ter-rotasi di perangkat lain -> lanjut silent re-auth
        } catch (_) {
          // Error jaringan saat refresh -> JANGAN logout, biarkan pakai sesi/cache lokal
          return _client.auth.currentUser != null;
        }
      }

      return await _silentReauthenticateFromSavedPrefs();
    } catch (_) {
      return _client.auth.currentUser != null;
    }
  }

  Future<bool> _silentReauthenticateFromSavedPrefs() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      if (prefs.getBool(loggedInFlagPrefKey) != true) return false;
      final encoded = prefs.getString(_reconnectCredPrefKey);
      if (encoded == null || encoded.isEmpty) return false;

      final decodedJson = utf8.decode(base64Decode(encoded));
      final map = Map<String, dynamic>.from(jsonDecode(decodedJson) as Map);
      final email = (map['e'] ?? '').toString().trim();
      final pass = (map['p'] ?? '').toString();
      if (email.isEmpty || pass.isEmpty) return false;

      final res = await _client.auth
          .signInWithPassword(email: email, password: pass)
          .timeout(const Duration(seconds: 10));
      return res.session != null;
    } catch (_) {
      return false;
    }
  }

  Future<StaffProfile?> fetchCurrentProfile() async {
    final user = _client.auth.currentUser;
    if (user == null) return null;

    final data = await _client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

    if (data != null) {
      return StaffProfile.fromJson(data);
    }

    return StaffProfile(
      id: user.id,
      fullName: (user.userMetadata?['full_name'] ??
              user.email?.split('@').first ??
              'Kasir')
          .toString(),
      role: 'kasir',
      assignedArea: 'all',
    );
  }

  Future<void> signIn(String email, String password) async {
    await _client.auth.signInWithPassword(
      email: email.trim(),
      password: password,
    );
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setBool(loggedInFlagPrefKey, true);
      final credPayload = base64Encode(
        utf8.encode(jsonEncode({'e': email.trim(), 'p': password})),
      );
      await prefs.setString(_reconnectCredPrefKey, credPayload);
    } catch (_) {}

    final profile = await fetchCurrentProfile();
    await logActivity(
      profile: profile,
      area: 'system',
      actionType: 'AUTH_LOGIN',
      actionLabel: 'Login Android Tablet APK (${email.trim()})',
      entityType: 'auth',
      details: {'email': email.trim(), 'platform': 'Android APK'},
    );
  }

  Future<void> signOut(StaffProfile? profile) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(loggedInFlagPrefKey);
      await prefs.remove(_reconnectCredPrefKey);
    } catch (_) {}

    await logActivity(
      profile: profile,
      area: 'system',
      actionType: 'AUTH_LOGOUT',
      actionLabel: 'Logout Android Tablet APK',
      entityType: 'auth',
    );
    try {
      await _client.auth.signOut();
    } catch (_) {}
  }

  Future<List<PosItemModel>> fetchItems() async {
    final rows = await _client
        .from('items')
        .select('''
          *,
          category:categories(*),
          units:item_units(*),
          price_tiers:item_price_tiers(*),
          recipes:item_recipes!parent_item_id(*)
        ''')
        .order('name', ascending: true);

    return (rows as List)
        .map((e) => PosItemModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<CategoryModel>> fetchCategories() async {
    final rows = await _client
        .from('categories')
        .select('*')
        .order('name', ascending: true);
    return (rows as List)
        .map((e) => CategoryModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<TransactionModel>> fetchTodayTransactions() async {
    final now = DateTime.now();
    final startOfDay = DateTime(now.year, now.month, now.day).toUtc();

    final rows = await _client
        .from('transactions')
        .select('''
          *,
          cashier:profiles(full_name),
          items:transaction_items(
            *,
            item:items(name, sku, area)
          )
        ''')
        .gte('created_at', startOfDay.toIso8601String())
        .order('created_at', ascending: false)
        .limit(100);

    return (rows as List)
        .map((e) => TransactionModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<List<RoastingBatchModel>> fetchRoastingBatches() async {
    final rows = await _client
        .from('roasting_batches')
        .select('*')
        .order('created_at', ascending: false)
        .limit(80);

    return (rows as List)
        .map((e) => RoastingBatchModel.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  Future<TransactionModel> processCheckout({
    required StaffProfile profile,
    required String area,
    required String customerName,
    required String orderType,
    required double discount,
    required String paymentMethod,
    required double amountPaid,
    required String notes,
    required List<CartLine> lines,
  }) async {
    final rpcItems = lines.map((line) {
      final combinedNotes = [
        if (line.combinedNotesForReceipt.isNotEmpty)
          line.combinedNotesForReceipt,
        if (line.packagingName != null && line.packagingName!.isNotEmpty)
          'Kemasan: ${line.packagingName}',
      ].join(' • ');

      return {
        'item_id': line.item.id,
        'unit_name': line.unitName,
        'qty': line.qty,
        'conversion_factor': line.conversionFactor,
        'unit_price': line.unitPrice,
        'item_notes': combinedNotes.isEmpty ? null : combinedNotes,
        'packaging_item_id': line.packagingItemId,
      };
    }).toList();

    final result = await _client.rpc('process_pos_transaction', params: {
      'p_area': area,
      'p_cashier_id': profile.id,
      'p_customer_name':
          customerName.trim().isEmpty ? 'Pelanggan Umum' : customerName.trim(),
      'p_order_type': orderType,
      'p_discount': discount,
      'p_payment_method': paymentMethod,
      'p_amount_paid': amountPaid,
      'p_notes': notes.trim().isEmpty ? null : notes.trim(),
      'p_items': rpcItems,
    }).timeout(const Duration(seconds: 12));

    final map = Map<String, dynamic>.from(result as Map);
    final invoiceNo = (map['invoice_number'] ?? '').toString();
    final totalAmt = (map['total_amount'] as num?)?.toDouble() ?? 0;

    await logActivity(
      profile: profile,
      area: area,
      actionType: 'POS_CHECKOUT',
      actionLabel:
          'Transaksi POS ${area.toUpperCase()} #$invoiceNo (${formatRupiah(totalAmt)}) [Android APK]',
      entityType: 'transaction',
      entityId: invoiceNo,
      details: {
        'invoice_number': invoiceNo,
        'total_amount': totalAmt,
        'payment_method': paymentMethod,
        'items_count': lines.length,
      },
    );

    return TransactionModel(
      id: (map['transaction_id'] ?? '').toString(),
      area: area,
      invoiceNumber: invoiceNo,
      cashierName: profile.fullName,
      customerName:
          customerName.trim().isEmpty ? 'Pelanggan Umum' : customerName.trim(),
      orderType: orderType,
      subtotal: (map['subtotal'] as num?)?.toDouble() ?? 0,
      discount: (map['discount'] as num?)?.toDouble() ?? 0,
      totalAmount: totalAmt,
      paymentMethod: paymentMethod,
      amountPaid: (map['amount_paid'] as num?)?.toDouble() ?? amountPaid,
      changeAmount: (map['change_amount'] as num?)?.toDouble() ?? 0,
      notes: notes,
      createdAt:
          (map['created_at'] ?? DateTime.now().toIso8601String()).toString(),
      items: lines
          .map(
            (l) => TransactionItemModel(
              id: l.lineId,
              itemId: l.item.id,
              itemName: l.item.name,
              itemArea: l.item.area,
              unitName: l.unitName,
              qty: l.qty.toDouble(),
              unitPrice: l.unitPrice,
              subtotal: l.subtotal,
              itemNotes: l.combinedNotesForReceipt,
            ),
          )
          .toList(),
    );
  }

  Future<String> syncPendingOfflineTransaction({
    required PendingOfflineTransaction pending,
    StaffProfile? profile,
  }) async {
    final origTime = formatDateTime(pending.createdAt);
    final syncTag =
        '[OFFLINE-SYNC | Ref: ${pending.localInvoiceNumber} | Waktu Asli: $origTime]';
    final mergedNotes = pending.notes.trim().isEmpty
        ? syncTag
        : '${pending.notes.trim()} • $syncTag';

    final result = await _client.rpc('process_pos_transaction', params: {
      'p_area': pending.area,
      'p_cashier_id': pending.cashierId.isNotEmpty
          ? pending.cashierId
          : (profile?.id ?? _client.auth.currentUser?.id),
      'p_customer_name': pending.customerName.trim().isEmpty
          ? 'Pelanggan Umum'
          : pending.customerName.trim(),
      'p_order_type': pending.orderType,
      'p_discount': pending.discount,
      'p_payment_method': pending.paymentMethod,
      'p_amount_paid': pending.amountPaid,
      'p_notes': mergedNotes,
      'p_items': pending.rpcItems,
    }).timeout(const Duration(seconds: 15));

    final map = Map<String, dynamic>.from(result as Map);
    final invoiceNo = (map['invoice_number'] ?? '').toString();
    final totalAmt =
        (map['total_amount'] as num?)?.toDouble() ?? pending.totalAmount;

    await logActivity(
      profile: profile,
      area: pending.area,
      actionType: 'POS_CHECKOUT',
      actionLabel:
          'Sinkron Offline POS ${pending.area.toUpperCase()} #$invoiceNo (${formatRupiah(totalAmt)}) [Ref: ${pending.localInvoiceNumber}]',
      entityType: 'transaction',
      entityId: invoiceNo,
      details: {
        'invoice_number': invoiceNo,
        'local_invoice_number': pending.localInvoiceNumber,
        'original_created_at': pending.createdAt,
        'total_amount': totalAmt,
        'payment_method': pending.paymentMethod,
        'items_count': pending.rpcItems.length,
        'offline_synced': true,
      },
    );

    return invoiceNo;
  }

  Future<String> voidTransaction({
    required StaffProfile profile,
    required TransactionModel trx,
    required String reason,
  }) async {
    // 1. Kembalikan stok berdasarkan stock_movements yang merujuk trx.id
    final movements = await _client
        .from('stock_movements')
        .select('*')
        .eq('reference_id', trx.id)
        .eq('type', 'sale');

    int restored = 0;
    for (final mv in (movements as List)) {
      final qtyRestore = ((mv['qty_change'] as num?)?.toDouble() ?? 0).abs();
      if (qtyRestore <= 0) continue;

      final target = await _client
          .from('items')
          .select('id, stock_qty, area')
          .eq('id', mv['item_id'])
          .maybeSingle();

      if (target != null) {
        final nextQty =
            ((target['stock_qty'] as num?)?.toDouble() ?? 0) + qtyRestore;
        await _client.from('items').update({
          'stock_qty': nextQty,
          'updated_at': DateTime.now().toUtc().toIso8601String(),
        }).eq('id', target['id']);

        await _client.from('stock_movements').insert({
          'area': target['area'] ?? mv['area'],
          'item_id': target['id'],
          'type': 'in',
          'qty_change': qtyRestore,
          'reference_id': trx.id,
          'notes':
              'Pengembalian stok VOID Struk #${trx.invoiceNumber} ($reason) oleh ${profile.fullName}',
          'created_by': profile.id,
        });
        restored++;
      }
    }

    // 2. Tandai transaksi sebagai VOID di kolom notes
    final voidNotes = encodeVoidTransactionNotes(
      trx.notes,
      reason: reason,
      voidedBy: '${profile.fullName} (${profile.role.toUpperCase()})',
    );

    await _client
        .from('transactions')
        .update({'notes': voidNotes}).eq('id', trx.id);

    // 3. Catat ke audit log
    await logActivity(
      profile: profile,
      area: trx.area,
      actionType: 'POS_VOID',
      actionLabel:
          'VOID / Cancel Transaksi #${trx.invoiceNumber} (${formatRupiah(trx.totalAmount)}) • Alasan: $reason',
      entityType: 'transaction',
      entityId: trx.invoiceNumber,
      status: 'warning',
      details: {
        'transaction_id': trx.id,
        'void_reason': reason,
        'restored_stock_movements': restored,
      },
    );

    return 'Transaksi #${trx.invoiceNumber} berhasil di-VOID ($restored mutasi stok dikembalikan).';
  }

  Future<String> recordJasaRoasting({
    required StaffProfile profile,
    required String roasterName,
    required String customerName,
    required String greenBeanName,
    required double greenWeightGram,
    required double roastedWeightGram,
    double? densityGL,
    double? moisturePct,
    required String roastLevel,
    required int batchCount,
    required String paymentMethod,
    required bool recordToPosIncome,
    required String notes,
  }) async {
    final now = DateTime.now();
    final dateTag =
        '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
    final rand = 100 + Random().nextInt(900);
    final batchCode = 'JASA-$dateTag-$rand';

    final weightLoss = double.parse(
      (((greenWeightGram - roastedWeightGram) / greenWeightGram) * 100)
          .toStringAsFixed(2),
    );
    const serviceFeePerBatch = 50000.0;
    const roasterFeePerBatch = 10000.0;
    final totalServiceFee = batchCount * serviceFeePerBatch;
    final totalRoasterFee = batchCount * roasterFeePerBatch;

    await _client.from('roasting_batches').insert({
      'batch_code': batchCode,
      'service_type': 'jasa_roasting',
      'roaster_name': roasterName.trim(),
      'customer_name':
          customerName.trim().isEmpty ? 'Pelanggan Jasa Roasting' : customerName.trim(),
      'green_bean_name': greenBeanName.trim(),
      'density_g_l': densityGL,
      'moisture_pct': moisturePct,
      'green_weight_gram': greenWeightGram,
      'roasted_weight_gram': roastedWeightGram,
      'weight_loss_pct': weightLoss,
      'roast_level': roastLevel,
      'batch_count': batchCount,
      'service_fee_per_batch': serviceFeePerBatch,
      'total_service_fee': totalServiceFee,
      'roaster_fee_per_batch': roasterFeePerBatch,
      'total_roaster_fee': totalRoasterFee,
      'notes': notes.trim(),
      'created_by': profile.id,
    });

    if (recordToPosIncome) {
      final jasaItem = await _client
          .from('items')
          .select('id')
          .eq('sku', 'RST-JASA-001')
          .maybeSingle();

      if (jasaItem != null) {
        await _client.rpc('process_pos_transaction', params: {
          'p_area': 'roastery',
          'p_cashier_id': profile.id,
          'p_customer_name': customerName.trim().isEmpty
              ? 'Pelanggan Jasa Roasting'
              : customerName.trim(),
          'p_order_type': 'roastery_retail',
          'p_discount': 0,
          'p_payment_method': paymentMethod,
          'p_amount_paid': totalServiceFee,
          'p_notes':
              'Jasa Roasting #$batchCode • Roaster: ${roasterName.trim()} ($batchCount batch) • ${greenBeanName.trim()}',
          'p_items': [
            {
              'item_id': jasaItem['id'],
              'unit_name': 'batch',
              'qty': batchCount,
              'conversion_factor': 1,
              'unit_price': serviceFeePerBatch,
              'item_notes':
                  'Roaster: ${roasterName.trim()} (Fee: ${formatRupiah(totalRoasterFee)}) • Susut $weightLoss%',
            }
          ],
        });
      }
    }

    await logActivity(
      profile: profile,
      area: 'roastery',
      actionType: 'ROASTING_BATCH',
      actionLabel:
          'Jasa Roasting #$batchCode • Roaster: ${roasterName.trim()} ($batchCount Batch, Fee: ${formatRupiah(totalRoasterFee)}) [Android APK]',
      entityType: 'roasting',
      entityId: batchCode,
      details: {
        'batch_code': batchCode,
        'roaster_name': roasterName.trim(),
        'batch_count': batchCount,
        'total_service_fee': totalServiceFee,
        'total_roaster_fee': totalRoasterFee,
        'weight_loss_pct': weightLoss,
      },
    );

    return 'Jasa Roasting #$batchCode ($batchCount Batch) berhasil dicatat! Fee Roaster: ${formatRupiah(totalRoasterFee)}';
  }

  Future<void> logActivity({
    required StaffProfile? profile,
    required String area,
    required String actionType,
    required String actionLabel,
    String? entityType,
    String? entityId,
    String status = 'success',
    Map<String, dynamic>? details,
  }) async {
    try {
      await _client.from('user_activity_logs').insert({
        'user_id': profile?.id ?? _client.auth.currentUser?.id,
        'user_email': _client.auth.currentUser?.email,
        'user_name': profile?.fullName ?? 'Kasir Android',
        'user_role': profile?.role ?? 'kasir',
        'area': area,
        'action_type': actionType,
        'action_label': actionLabel,
        'entity_type': entityType,
        'entity_id': entityId,
        'status': status,
        'device_info': 'Android Tablet • Native Flutter APK',
        'details': details ?? {},
      });
    } catch (_) {
      // Jangan blokir operasional kasir jika log gagal
    }
  }

  Future<CashierShiftModel?> fetchActiveOpenShift(String area) async {
    try {
      final row = await _client
          .from('cashier_shifts')
          .select('*')
          .eq('area', area)
          .eq('status', 'open')
          .order('checked_in_at', ascending: false)
          .limit(1)
          .maybeSingle();

      if (row != null) {
        return CashierShiftModel.fromJson(Map<String, dynamic>.from(row));
      }
      return null;
    } on PostgrestException catch (pgErr) {
      final isMissingTable = pgErr.code == '42P01' ||
          pgErr.message.toLowerCase().contains('cashier_shifts');
      if (!isMissingTable) rethrow;

      final logs = await _client
          .from('user_activity_logs')
          .select('*')
          .eq('area', area)
          .inFilter('action_type', ['SHIFT_CHECKIN', 'SHIFT_SETTLEMENT'])
          .order('created_at', ascending: false)
          .limit(10);

      for (final row in (logs as List)) {
        final act = (row['action_type'] ?? '').toString();
        if (act == 'SHIFT_SETTLEMENT') return null;
        if (act == 'SHIFT_CHECKIN') {
          final det =
              Map<String, dynamic>.from((row['details'] as Map?) ?? {});
          return CashierShiftModel(
            id: (det['shift_id'] ?? row['entity_id'] ?? row['id']).toString(),
            area: area,
            cashierName:
                (det['cashier_name'] ?? row['user_name'] ?? 'Kasir').toString(),
            status: 'open',
            startingCash: (det['starting_cash'] as num?)?.toDouble() ?? 0,
            checkinFacePhoto: det['checkin_face_photo']?.toString(),
            checkedInAt:
                (det['checked_in_at'] ?? row['created_at']).toString(),
          );
        }
      }
      return null;
    }
  }

  Future<CashierShiftModel> checkInShift({
    required StaffProfile profile,
    required String area,
    required String cashierName,
    required double startingCash,
    required String facePhotoBase64,
  }) async {
    final nowIso = DateTime.now().toUtc().toIso8601String();
    CashierShiftModel? created;

    try {
      final inserted = await _client
          .from('cashier_shifts')
          .insert({
            'area': area,
            'cashier_user_id': profile.id,
            'cashier_name': cashierName.trim(),
            'status': 'open',
            'starting_cash': startingCash,
            'checkin_face_photo': facePhotoBase64,
            'checked_in_at': nowIso,
          })
          .select('*')
          .single();
      created = CashierShiftModel.fromJson(Map<String, dynamic>.from(inserted));
    } catch (_) {
      created = CashierShiftModel(
        id: 'SHIFT-${DateTime.now().millisecondsSinceEpoch}',
        area: area,
        cashierName: cashierName.trim(),
        status: 'open',
        startingCash: startingCash,
        checkinFacePhoto: facePhotoBase64,
        checkedInAt: nowIso,
      );
    }

    await logActivity(
      profile: profile,
      area: area,
      actionType: 'SHIFT_CHECKIN',
      actionLabel:
          'Check-In Kasir ${area.toUpperCase()}: ${cashierName.trim()} (Kas Starting: ${formatRupiah(startingCash)}) [Android APK]',
      entityType: 'shift',
      entityId: created.id,
      details: {
        'shift_id': created.id,
        'cashier_name': cashierName.trim(),
        'starting_cash': startingCash,
        'checked_in_at': nowIso,
        'face_verified': true,
        'checkin_face_photo': facePhotoBase64,
      },
    );

    return created;
  }

  Future<SettlementRecapModel> settleShift({
    required StaffProfile profile,
    required CashierShiftModel shift,
    required double actualDrawerCash,
    required String closingNotes,
  }) async {
    final closedAt = DateTime.now().toUtc().toIso8601String();

    final rows = await _client
        .from('transactions')
        .select(
            'id, area, total_amount, payment_method, notes, created_at, items:transaction_items(qty, subtotal, item:items(area))')
        .gte('created_at', shift.checkedInAt)
        .lte('created_at', closedAt);

    int uniqueBills = 0;
    int barBills = 0, barItems = 0;
    double barCash = 0, barTransfer = 0, barQris = 0;
    int rstBills = 0, rstItems = 0;
    double rstCash = 0, rstTransfer = 0, rstQris = 0;

    for (final trx in (rows as List)) {
      final voidMeta = parseVoidTransactionNotes(trx['notes']?.toString());
      if (voidMeta.isVoided) continue;

      uniqueBills++;
      final trxArea = (trx['area'] ?? 'bar').toString();
      final totalAmt = (trx['total_amount'] as num?)?.toDouble() ?? 0;
      final pm = (trx['payment_method'] ?? '').toString();

      int barQty = 0;
      int rstQty = 0;
      double barLineSub = 0;
      double rstLineSub = 0;

      for (final ti in ((trx['items'] as List?) ?? [])) {
        final q = ((ti['qty'] as num?)?.toInt() ?? 0);
        final sub = (ti['subtotal'] as num?)?.toDouble() ?? 0;
        final itemObj = ti['item'] as Map?;
        final itemArea = (itemObj?['area'] ?? trxArea).toString();
        if (itemArea == 'roastery') {
          rstQty += q;
          rstLineSub += sub;
        } else {
          barQty += q;
          barLineSub += sub;
        }
      }

      final hasBar = barQty > 0;
      final hasRst = rstQty > 0;
      double barAmt = 0;
      double rstAmt = 0;

      if (hasBar && hasRst) {
        final lineSum = barLineSub + rstLineSub;
        if (lineSum > 0) {
          rstAmt = ((totalAmt * rstLineSub) / lineSum).roundToDouble();
          barAmt = totalAmt - rstAmt;
        } else {
          if (trxArea == 'roastery') {
            rstAmt = totalAmt;
          } else {
            barAmt = totalAmt;
          }
        }
        barBills++;
        rstBills++;
      } else if (hasRst || (!hasBar && trxArea == 'roastery')) {
        rstAmt = totalAmt;
        rstBills++;
      } else {
        barAmt = totalAmt;
        barBills++;
      }

      barItems += barQty;
      rstItems += rstQty;

      if (pm == 'cash') {
        barCash += barAmt;
        rstCash += rstAmt;
      } else if (pm == 'transfer') {
        barTransfer += barAmt;
        rstTransfer += rstAmt;
      } else if (pm == 'qris') {
        barQris += barAmt;
        rstQris += rstAmt;
      }
    }

    final barSummary = AreaSettlementSummaryModel(
      bills: barBills,
      items: barItems,
      cash: barCash,
      transfer: barTransfer,
      qris: barQris,
      omzet: barCash + barTransfer + barQris,
    );
    final roasterySummary = AreaSettlementSummaryModel(
      bills: rstBills,
      items: rstItems,
      cash: rstCash,
      transfer: rstTransfer,
      qris: rstQris,
      omzet: rstCash + rstTransfer + rstQris,
    );

    final totalBills = uniqueBills;
    final totalItems = barItems + rstItems;
    final totalCash = barCash + rstCash;
    final totalTransfer = barTransfer + rstTransfer;
    final totalQris = barQris + rstQris;
    final totalOmzet = totalCash + totalTransfer + totalQris;
    final expectedDrawer = shift.startingCash + totalCash;
    final variance = actualDrawerCash - expectedDrawer;

    if (!shift.id.startsWith('SHIFT-')) {
      try {
        await _client.from('cashier_shifts').update({
          'status': 'closed',
          'closed_at': closedAt,
          'closed_by_name': shift.cashierName,
          'total_bills': totalBills,
          'total_items': totalItems,
          'total_cash': totalCash,
          'total_transfer': totalTransfer,
          'total_qris': totalQris,
          'total_omzet': totalOmzet,
          'expected_drawer_cash': expectedDrawer,
          'actual_drawer_cash': actualDrawerCash,
          'cash_variance': variance,
          'closing_notes': closingNotes.trim().isEmpty ? null : closingNotes.trim(),
          'updated_at': closedAt,
        }).eq('id', shift.id);
      } catch (_) {}
    }

    final recap = SettlementRecapModel(
      shiftId: shift.id,
      area: shift.area,
      cashierName: shift.cashierName,
      checkedInAt: shift.checkedInAt,
      closedAt: closedAt,
      startingCash: shift.startingCash,
      barSummary: barSummary,
      roasterySummary: roasterySummary,
      totalBills: totalBills,
      totalItems: totalItems,
      totalCash: totalCash,
      totalTransfer: totalTransfer,
      totalQris: totalQris,
      totalOmzet: totalOmzet,
      expectedDrawerCash: expectedDrawer,
      actualDrawerCash: actualDrawerCash,
      cashVariance: variance,
      closingNotes: closingNotes.trim(),
    );

    await logActivity(
      profile: profile,
      area: shift.area,
      actionType: 'SHIFT_SETTLEMENT',
      actionLabel:
          'Settlement Closing ${shift.area.toUpperCase()} (${shift.cashierName}): $totalBills Bill, $totalItems Item, Omzet ${formatRupiah(totalOmzet)} [Android APK]',
      entityType: 'shift',
      entityId: shift.id,
      details: {
        'shift_id': shift.id,
        'cashier_name': shift.cashierName,
        'starting_cash': shift.startingCash,
        'total_bills': totalBills,
        'total_items': totalItems,
        'total_cash': totalCash,
        'total_transfer': totalTransfer,
        'total_qris': totalQris,
        'total_omzet': totalOmzet,
        'expected_drawer_cash': expectedDrawer,
        'actual_drawer_cash': actualDrawerCash,
        'cash_variance': variance,
        'closing_notes': closingNotes.trim(),
      },
    );

    return recap;
  }
}
