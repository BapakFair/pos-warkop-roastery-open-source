class StaffProfile {
  final String id;
  final String fullName;
  final String role; // 'admin' | 'kasir'
  final String assignedArea; // 'all' | 'bar' | 'roastery'

  const StaffProfile({
    required this.id,
    required this.fullName,
    required this.role,
    required this.assignedArea,
  });

  bool get isAdmin => role == 'admin';

  Map<String, dynamic> toJson() => {
        'id': id,
        'full_name': fullName,
        'role': role,
        'assigned_area': assignedArea,
      };

  factory StaffProfile.fromJson(Map<String, dynamic> json) {
    return StaffProfile(
      id: json['id'].toString(),
      fullName: (json['full_name'] ?? 'Staff Kopi Rahayu').toString(),
      role: (json['role'] ?? 'kasir').toString(),
      assignedArea: (json['assigned_area'] ?? 'all').toString(),
    );
  }
}

class CategoryModel {
  final String id;
  final String area;
  final String name;

  const CategoryModel({
    required this.id,
    required this.area,
    required this.name,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'area': area,
        'name': name,
      };

  factory CategoryModel.fromJson(Map<String, dynamic> json) {
    return CategoryModel(
      id: json['id'].toString(),
      area: (json['area'] ?? 'bar').toString(),
      name: (json['name'] ?? '').toString(),
    );
  }
}

class ItemUnitModel {
  final String id;
  final String itemId;
  final String unitName;
  final double conversionFactor;
  final double sellPrice;

  const ItemUnitModel({
    required this.id,
    required this.itemId,
    required this.unitName,
    required this.conversionFactor,
    required this.sellPrice,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'item_id': itemId,
        'unit_name': unitName,
        'conversion_factor': conversionFactor,
        'sell_price': sellPrice,
      };

  factory ItemUnitModel.fromJson(Map<String, dynamic> json) {
    return ItemUnitModel(
      id: json['id'].toString(),
      itemId: json['item_id'].toString(),
      unitName: (json['unit_name'] ?? '').toString(),
      conversionFactor: _toDouble(json['conversion_factor'], 1),
      sellPrice: _toDouble(json['sell_price'], 0),
    );
  }
}

class ItemPriceTierModel {
  final String id;
  final String itemId;
  final int minQty;
  final double pricePerUnit;

  const ItemPriceTierModel({
    required this.id,
    required this.itemId,
    required this.minQty,
    required this.pricePerUnit,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'item_id': itemId,
        'min_qty': minQty,
        'price_per_unit': pricePerUnit,
      };

  factory ItemPriceTierModel.fromJson(Map<String, dynamic> json) {
    return ItemPriceTierModel(
      id: json['id'].toString(),
      itemId: json['item_id'].toString(),
      minQty: _toDouble(json['min_qty'], 1).toInt(),
      pricePerUnit: _toDouble(json['price_per_unit'], 0),
    );
  }
}

class ItemRecipeModel {
  final String id;
  final String ingredientItemId;
  final double qtyNeeded;

  const ItemRecipeModel({
    required this.id,
    required this.ingredientItemId,
    required this.qtyNeeded,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'ingredient_item_id': ingredientItemId,
        'qty_needed': qtyNeeded,
      };

  factory ItemRecipeModel.fromJson(Map<String, dynamic> json) {
    return ItemRecipeModel(
      id: json['id'].toString(),
      ingredientItemId: json['ingredient_item_id'].toString(),
      qtyNeeded: _toDouble(json['qty_needed'], 0),
    );
  }
}

class PosItemModel {
  final String id;
  final String area; // 'bar' | 'roastery'
  final String itemType; // 'menu_product' | 'raw_material' | 'both'
  final String sku;
  final String? barcode;
  final String name;
  final String? categoryId;
  final String? categoryName;
  final String baseUnit;
  final double buyPrice;
  final double sellPrice;
  final double stockQty;
  final double minStockAlert;
  final bool trackStock;
  final bool isActive;
  final List<ItemUnitModel> units;
  final List<ItemPriceTierModel> priceTiers;
  final List<ItemRecipeModel> recipes;

  const PosItemModel({
    required this.id,
    required this.area,
    required this.itemType,
    required this.sku,
    this.barcode,
    required this.name,
    this.categoryId,
    this.categoryName,
    required this.baseUnit,
    required this.buyPrice,
    required this.sellPrice,
    required this.stockQty,
    required this.minStockAlert,
    required this.trackStock,
    required this.isActive,
    this.units = const [],
    this.priceTiers = const [],
    this.recipes = const [],
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'area': area,
        'item_type': itemType,
        'sku': sku,
        'barcode': barcode,
        'name': name,
        'category_id': categoryId,
        'category': categoryName != null ? {'name': categoryName} : null,
        'base_unit': baseUnit,
        'buy_price': buyPrice,
        'sell_price': sellPrice,
        'stock_qty': stockQty,
        'min_stock_alert': minStockAlert,
        'track_stock': trackStock,
        'is_active': isActive,
        'units': units.map((u) => u.toJson()).toList(),
        'price_tiers': priceTiers.map((t) => t.toJson()).toList(),
        'recipes': recipes.map((r) => r.toJson()).toList(),
      };

  factory PosItemModel.fromJson(Map<String, dynamic> json) {
    final catObj = json['category'] as Map<String, dynamic>?;
    final rawUnits = (json['units'] as List?) ?? [];
    final rawTiers = (json['price_tiers'] as List?) ?? [];
    final rawRecipes = (json['recipes'] as List?) ?? [];

    return PosItemModel(
      id: json['id'].toString(),
      area: (json['area'] ?? 'bar').toString(),
      itemType: (json['item_type'] ?? 'menu_product').toString(),
      sku: (json['sku'] ?? '').toString(),
      barcode: json['barcode']?.toString(),
      name: (json['name'] ?? '').toString(),
      categoryId: json['category_id']?.toString(),
      categoryName: catObj?['name']?.toString(),
      baseUnit: (json['base_unit'] ?? 'pcs').toString(),
      buyPrice: _toDouble(json['buy_price'], 0),
      sellPrice: _toDouble(json['sell_price'], 0),
      stockQty: _toDouble(json['stock_qty'], 0),
      minStockAlert: _toDouble(json['min_stock_alert'], 0),
      trackStock: json['track_stock'] == true,
      isActive: json['is_active'] != false,
      units: rawUnits
          .map((e) => ItemUnitModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      priceTiers: rawTiers
          .map((e) => ItemPriceTierModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      recipes: rawRecipes
          .map((e) => ItemRecipeModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
    );
  }
}

class AddOnOption {
  final String id;
  final String name;
  final String? subtitle;
  final double price;

  const AddOnOption({
    required this.id,
    required this.name,
    this.subtitle,
    required this.price,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'subtitle': subtitle,
        'price': price,
      };

  factory AddOnOption.fromJson(Map<String, dynamic> json) => AddOnOption(
        id: (json['id'] ?? '').toString(),
        name: (json['name'] ?? '').toString(),
        subtitle: json['subtitle']?.toString(),
        price: _toDouble(json['price'], 0),
      );
}

// Sample Add-Ons / Modifiers (Silakan sesuaikan nama & harga dengan kedai Anda)
const List<AddOnOption> kDrinkAddOns = [
  AddOnOption(id: 'addon-extra-shot', name: 'Extra 1 Shot Espresso', price: 6000),
  AddOnOption(id: 'addon-oat-milk', name: 'Upgrade Susu Oat', price: 8000),
  AddOnOption(id: 'addon-syrup-pandan', name: 'Sirup Pandan', price: 4000),
  AddOnOption(id: 'addon-syrup-butterscotch', name: 'Sirup Butterscotch', price: 4000),
  AddOnOption(id: 'addon-syrup-irish', name: 'Sirup Irish Cream', price: 4000),
  AddOnOption(id: 'addon-whipped-cream', name: 'Whipped Cream', price: 5000),
  AddOnOption(id: 'addon-jelly-coffee', name: 'Coffee Jelly', price: 4000),
];

class CartLine {
  final String lineId;
  final PosItemModel item;
  final String unitName;
  final double conversionFactor;
  final double baseUnitPrice;
  double unitPrice;
  int qty;
  int printedQty;
  String itemNotes;
  List<AddOnOption> addons;
  final String? packagingItemId;
  final String? packagingName;

  CartLine({
    required this.lineId,
    required this.item,
    required this.unitName,
    required this.conversionFactor,
    required this.baseUnitPrice,
    required this.unitPrice,
    required this.qty,
    this.printedQty = 0,
    this.itemNotes = '',
    List<AddOnOption>? addons,
    this.packagingItemId,
    this.packagingName,
  }) : addons = addons ?? [];

  int get unprintedQty => (qty - printedQty).clamp(0, qty);

  double get addonsTotal =>
      addons.fold<double>(0, (sum, a) => sum + a.price);

  double get subtotal => qty * unitPrice;

  String get combinedNotesForReceipt {
    final parts = <String>[];
    if (addons.isNotEmpty) {
      parts.add(
        'Add-On: ${addons.map((a) => '${a.name} (+${(a.price / 1000).toInt()}k)').join(', ')}',
      );
    }
    if (itemNotes.trim().isNotEmpty) {
      parts.add(itemNotes.trim());
    }
    return parts.join(' • ');
  }

  void recalculateTierPrice() {
    if (item.priceTiers.isEmpty) {
      unitPrice = baseUnitPrice + addonsTotal;
      return;
    }
    final eligible =
        item.priceTiers.where((t) => qty >= t.minQty).toList()
          ..sort((a, b) => b.minQty.compareTo(a.minQty));
    if (eligible.isNotEmpty) {
      unitPrice = eligible.first.pricePerUnit + addonsTotal;
    } else {
      unitPrice = baseUnitPrice + addonsTotal;
    }
  }
}

class SavedOpenBillModel {
  final String billId;
  final String area;
  final String billLabel;
  final String customerName;
  final String orderType;
  final double discount;
  final String notes;
  final String savedAt;
  final List<Map<String, dynamic>> rawLines;

  const SavedOpenBillModel({
    required this.billId,
    required this.area,
    required this.billLabel,
    required this.customerName,
    required this.orderType,
    required this.discount,
    required this.notes,
    required this.savedAt,
    required this.rawLines,
  });

  double get estimatedTotal {
    final sub = rawLines.fold<double>(
      0,
      (s, l) => s + (_toDouble(l['qty'], 1) * _toDouble(l['unit_price'], 0)),
    );
    return (sub - discount).clamp(0, double.infinity).toDouble();
  }

  int get totalPrintedQty => rawLines.fold<int>(
        0,
        (s, l) => s + ((l['printed_qty'] as num?)?.toInt() ?? 0),
      );

  int get totalUnprintedQty => rawLines.fold<int>(0, (s, l) {
        final q = (l['qty'] as num?)?.toInt() ?? 1;
        final p = (l['printed_qty'] as num?)?.toInt() ?? 0;
        return s + (q - p > 0 ? q - p : 0);
      });

  List<Map<String, dynamic>> get deltaRawLines {
    final out = <Map<String, dynamic>>[];
    for (final l in rawLines) {
      final q = (l['qty'] as num?)?.toInt() ?? 1;
      final p = (l['printed_qty'] as num?)?.toInt() ?? 0;
      final delta = q - p;
      if (delta > 0) {
        out.add({...l, 'qty': delta});
      }
    }
    return out;
  }

  Map<String, dynamic> toJson() => {
        'billId': billId,
        'area': area,
        'billLabel': billLabel,
        'customerName': customerName,
        'orderType': orderType,
        'discount': discount,
        'notes': notes,
        'savedAt': savedAt,
        'rawLines': rawLines,
      };

  factory SavedOpenBillModel.fromJson(Map<String, dynamic> json) {
    final list = (json['rawLines'] as List?) ?? [];
    return SavedOpenBillModel(
      billId: (json['billId'] ?? '').toString(),
      area: (json['area'] ?? 'bar').toString(),
      billLabel: (json['billLabel'] ?? 'Open Bill').toString(),
      customerName: (json['customerName'] ?? 'Pelanggan').toString(),
      orderType: (json['orderType'] ?? 'dine_in').toString(),
      discount: _toDouble(json['discount'], 0),
      notes: (json['notes'] ?? '').toString(),
      savedAt: (json['savedAt'] ?? '').toString(),
      rawLines: list.map((e) => Map<String, dynamic>.from(e as Map)).toList(),
    );
  }
}

class TransactionItemModel {
  final String id;
  final String itemId;
  final String itemName;
  final String? itemArea;
  final String unitName;
  final double qty;
  final double unitPrice;
  final double subtotal;
  final String itemNotes;

  const TransactionItemModel({
    required this.id,
    required this.itemId,
    required this.itemName,
    this.itemArea,
    required this.unitName,
    required this.qty,
    required this.unitPrice,
    required this.subtotal,
    required this.itemNotes,
  });

  Map<String, dynamic> toJson() => {
        'id': id,
        'item_id': itemId,
        'item': {'name': itemName, 'area': itemArea},
        'unit_name': unitName,
        'qty': qty,
        'unit_price': unitPrice,
        'subtotal': subtotal,
        'item_notes': itemNotes,
      };

  factory TransactionItemModel.fromJson(Map<String, dynamic> json) {
    final itemObj = json['item'] as Map<String, dynamic>?;
    return TransactionItemModel(
      id: json['id'].toString(),
      itemId: json['item_id'].toString(),
      itemName: (itemObj?['name'] ?? 'Item').toString(),
      itemArea: itemObj?['area']?.toString(),
      unitName: (json['unit_name'] ?? 'pcs').toString(),
      qty: _toDouble(json['qty'], 1),
      unitPrice: _toDouble(json['unit_price'], 0),
      subtotal: _toDouble(json['subtotal'], 0),
      itemNotes: (json['item_notes'] ?? '').toString(),
    );
  }
}

class TransactionModel {
  final String id;
  final String area;
  final String invoiceNumber;
  final String cashierName;
  final String customerName;
  final String orderType;
  final double subtotal;
  final double discount;
  final double totalAmount;
  final String paymentMethod;
  final double amountPaid;
  final double changeAmount;
  final String notes;
  final String createdAt;
  final List<TransactionItemModel> items;
  final List<TransactionItemModel>? unprintedBarItems;
  final bool isOfflinePending;

  const TransactionModel({
    required this.id,
    required this.area,
    required this.invoiceNumber,
    required this.cashierName,
    required this.customerName,
    required this.orderType,
    required this.subtotal,
    required this.discount,
    required this.totalAmount,
    required this.paymentMethod,
    required this.amountPaid,
    required this.changeAmount,
    required this.notes,
    required this.createdAt,
    required this.items,
    this.unprintedBarItems,
    this.isOfflinePending = false,
  });

  TransactionModel copyWithUnprintedBarItems(
      List<TransactionItemModel>? deltaItems) {
    return TransactionModel(
      id: id,
      area: area,
      invoiceNumber: invoiceNumber,
      cashierName: cashierName,
      customerName: customerName,
      orderType: orderType,
      subtotal: subtotal,
      discount: discount,
      totalAmount: totalAmount,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      changeAmount: changeAmount,
      notes: notes,
      createdAt: createdAt,
      items: items,
      unprintedBarItems: deltaItems,
      isOfflinePending: isOfflinePending,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'area': area,
        'invoice_number': invoiceNumber,
        'cashier': {'full_name': cashierName},
        'customer_name': customerName,
        'order_type': orderType,
        'subtotal': subtotal,
        'discount': discount,
        'total_amount': totalAmount,
        'payment_method': paymentMethod,
        'amount_paid': amountPaid,
        'change_amount': changeAmount,
        'notes': notes,
        'created_at': createdAt,
        'items': items.map((i) => i.toJson()).toList(),
        'is_offline_pending': isOfflinePending,
      };

  factory TransactionModel.fromJson(Map<String, dynamic> json) {
    final cashierObj = json['cashier'] as Map<String, dynamic>?;
    final rawItems = (json['items'] as List?) ?? [];
    return TransactionModel(
      id: json['id'].toString(),
      area: (json['area'] ?? 'bar').toString(),
      invoiceNumber: (json['invoice_number'] ?? '').toString(),
      cashierName: (cashierObj?['full_name'] ?? 'Kasir').toString(),
      customerName: (json['customer_name'] ?? 'Pelanggan Umum').toString(),
      orderType: (json['order_type'] ?? 'dine_in').toString(),
      subtotal: _toDouble(json['subtotal'], 0),
      discount: _toDouble(json['discount'], 0),
      totalAmount: _toDouble(json['total_amount'], 0),
      paymentMethod: (json['payment_method'] ?? 'cash').toString(),
      amountPaid: _toDouble(json['amount_paid'], 0),
      changeAmount: _toDouble(json['change_amount'], 0),
      notes: (json['notes'] ?? '').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
      items: rawItems
          .map(
              (e) => TransactionItemModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      isOfflinePending: json['is_offline_pending'] == true,
    );
  }
}

class RoastingBatchModel {
  final String id;
  final String batchCode;
  final String serviceType;
  final String roasterName;
  final String customerName;
  final String greenBeanName;
  final double? densityGL;
  final double? moisturePct;
  final double greenWeightGram;
  final double roastedWeightGram;
  final double weightLossPct;
  final String roastLevel;
  final int batchCount;
  final double totalServiceFee;
  final double totalRoasterFee;
  final String notes;
  final String createdAt;

  const RoastingBatchModel({
    required this.id,
    required this.batchCode,
    required this.serviceType,
    required this.roasterName,
    required this.customerName,
    required this.greenBeanName,
    this.densityGL,
    this.moisturePct,
    required this.greenWeightGram,
    required this.roastedWeightGram,
    required this.weightLossPct,
    required this.roastLevel,
    required this.batchCount,
    required this.totalServiceFee,
    required this.totalRoasterFee,
    required this.notes,
    required this.createdAt,
  });

  factory RoastingBatchModel.fromJson(Map<String, dynamic> json) {
    return RoastingBatchModel(
      id: json['id'].toString(),
      batchCode: (json['batch_code'] ?? '').toString(),
      serviceType: (json['service_type'] ?? 'jasa_roasting').toString(),
      roasterName: (json['roaster_name'] ?? 'Roaster').toString(),
      customerName: (json['customer_name'] ?? 'Pelanggan').toString(),
      greenBeanName: (json['green_bean_name'] ?? 'Green Bean').toString(),
      densityGL: json['density_g_l'] != null
          ? _toDouble(json['density_g_l'], 0)
          : null,
      moisturePct: json['moisture_pct'] != null
          ? _toDouble(json['moisture_pct'], 0)
          : null,
      greenWeightGram: _toDouble(json['green_weight_gram'], 0),
      roastedWeightGram: _toDouble(json['roasted_weight_gram'], 0),
      weightLossPct: _toDouble(json['weight_loss_pct'], 0),
      roastLevel: (json['roast_level'] ?? 'Medium').toString(),
      batchCount: _toDouble(json['batch_count'], 1).toInt(),
      totalServiceFee: _toDouble(json['total_service_fee'], 50000),
      totalRoasterFee: _toDouble(json['total_roaster_fee'], 10000),
      notes: (json['notes'] ?? '').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
    );
  }
}

double _toDouble(dynamic val, double fallback) {
  if (val == null) return fallback;
  if (val is num) return val.toDouble();
  return double.tryParse(val.toString()) ?? fallback;
}

class CashierShiftModel {
  final String id;
  final String area;
  final String cashierName;
  final String status; // 'open' | 'closed'
  final double startingCash;
  final String? checkinFacePhoto;
  final String checkedInAt;

  const CashierShiftModel({
    required this.id,
    required this.area,
    required this.cashierName,
    required this.status,
    required this.startingCash,
    this.checkinFacePhoto,
    required this.checkedInAt,
  });

  bool get isPreviousDay {
    try {
      final dt = DateTime.parse(checkedInAt).toLocal();
      final now = DateTime.now();
      return dt.year != now.year || dt.month != now.month || dt.day != now.day;
    } catch (_) {
      return false;
    }
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'area': area,
        'cashier_name': cashierName,
        'status': status,
        'starting_cash': startingCash,
        'checkin_face_photo': checkinFacePhoto,
        'checked_in_at': checkedInAt,
      };

  factory CashierShiftModel.fromJson(Map<String, dynamic> json) {
    return CashierShiftModel(
      id: (json['id'] ?? '').toString(),
      area: (json['area'] ?? 'bar').toString(),
      cashierName: (json['cashier_name'] ?? 'Kasir').toString(),
      status: (json['status'] ?? 'open').toString(),
      startingCash: _toDouble(json['starting_cash'], 0),
      checkinFacePhoto: json['checkin_face_photo']?.toString(),
      checkedInAt:
          (json['checked_in_at'] ?? DateTime.now().toIso8601String()).toString(),
    );
  }
}

class AreaSettlementSummaryModel {
  final int bills;
  final int items;
  final double cash;
  final double transfer;
  final double qris;
  final double omzet;

  const AreaSettlementSummaryModel({
    required this.bills,
    required this.items,
    required this.cash,
    required this.transfer,
    required this.qris,
    required this.omzet,
  });
}

class SettlementRecapModel {
  final String shiftId;
  final String area;
  final String cashierName;
  final String checkedInAt;
  final String closedAt;
  final double startingCash;
  final AreaSettlementSummaryModel barSummary;
  final AreaSettlementSummaryModel roasterySummary;
  final int totalBills;
  final int totalItems;
  final double totalCash;
  final double totalTransfer;
  final double totalQris;
  final double totalOmzet;
  final double expectedDrawerCash;
  final double actualDrawerCash;
  final double cashVariance;
  final String closingNotes;

  const SettlementRecapModel({
    required this.shiftId,
    required this.area,
    required this.cashierName,
    required this.checkedInAt,
    required this.closedAt,
    required this.startingCash,
    required this.barSummary,
    required this.roasterySummary,
    required this.totalBills,
    required this.totalItems,
    required this.totalCash,
    required this.totalTransfer,
    required this.totalQris,
    required this.totalOmzet,
    required this.expectedDrawerCash,
    required this.actualDrawerCash,
    required this.cashVariance,
    required this.closingNotes,
  });
}

class PendingOfflineTransaction {
  final String localId;
  final String localInvoiceNumber;
  final String area;
  final String cashierId;
  final String cashierName;
  final String customerName;
  final String orderType;
  final double subtotal;
  final double discount;
  final double totalAmount;
  final String paymentMethod;
  final double amountPaid;
  final double changeAmount;
  final String notes;
  final String createdAt;
  final List<Map<String, dynamic>> rpcItems;
  final List<TransactionItemModel> receiptItems;
  final String? lastSyncError;

  const PendingOfflineTransaction({
    required this.localId,
    required this.localInvoiceNumber,
    required this.area,
    required this.cashierId,
    required this.cashierName,
    required this.customerName,
    required this.orderType,
    required this.subtotal,
    required this.discount,
    required this.totalAmount,
    required this.paymentMethod,
    required this.amountPaid,
    required this.changeAmount,
    required this.notes,
    required this.createdAt,
    required this.rpcItems,
    required this.receiptItems,
    this.lastSyncError,
  });

  PendingOfflineTransaction copyWithError(String? err) {
    return PendingOfflineTransaction(
      localId: localId,
      localInvoiceNumber: localInvoiceNumber,
      area: area,
      cashierId: cashierId,
      cashierName: cashierName,
      customerName: customerName,
      orderType: orderType,
      subtotal: subtotal,
      discount: discount,
      totalAmount: totalAmount,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      changeAmount: changeAmount,
      notes: notes,
      createdAt: createdAt,
      rpcItems: rpcItems,
      receiptItems: receiptItems,
      lastSyncError: err,
    );
  }

  TransactionModel toTransactionModel() {
    return TransactionModel(
      id: localId,
      area: area,
      invoiceNumber: localInvoiceNumber,
      cashierName: cashierName,
      customerName: customerName,
      orderType: orderType,
      subtotal: subtotal,
      discount: discount,
      totalAmount: totalAmount,
      paymentMethod: paymentMethod,
      amountPaid: amountPaid,
      changeAmount: changeAmount,
      notes: notes,
      createdAt: createdAt,
      items: receiptItems,
      isOfflinePending: true,
    );
  }

  Map<String, dynamic> toJson() => {
        'local_id': localId,
        'local_invoice_number': localInvoiceNumber,
        'area': area,
        'cashier_id': cashierId,
        'cashier_name': cashierName,
        'customer_name': customerName,
        'order_type': orderType,
        'subtotal': subtotal,
        'discount': discount,
        'total_amount': totalAmount,
        'payment_method': paymentMethod,
        'amount_paid': amountPaid,
        'change_amount': changeAmount,
        'notes': notes,
        'created_at': createdAt,
        'rpc_items': rpcItems,
        'receipt_items': receiptItems.map((i) => i.toJson()).toList(),
        'last_sync_error': lastSyncError,
      };

  factory PendingOfflineTransaction.fromJson(Map<String, dynamic> json) {
    final rawRpc = (json['rpc_items'] as List?) ?? [];
    final rawItems = (json['receipt_items'] as List?) ?? [];
    return PendingOfflineTransaction(
      localId: (json['local_id'] ?? '').toString(),
      localInvoiceNumber: (json['local_invoice_number'] ?? '').toString(),
      area: (json['area'] ?? 'bar').toString(),
      cashierId: (json['cashier_id'] ?? '').toString(),
      cashierName: (json['cashier_name'] ?? 'Kasir').toString(),
      customerName: (json['customer_name'] ?? 'Pelanggan Umum').toString(),
      orderType: (json['order_type'] ?? 'dine_in').toString(),
      subtotal: _toDouble(json['subtotal'], 0),
      discount: _toDouble(json['discount'], 0),
      totalAmount: _toDouble(json['total_amount'], 0),
      paymentMethod: (json['payment_method'] ?? 'cash').toString(),
      amountPaid: _toDouble(json['amount_paid'], 0),
      changeAmount: _toDouble(json['change_amount'], 0),
      notes: (json['notes'] ?? '').toString(),
      createdAt: (json['created_at'] ?? '').toString(),
      rpcItems: rawRpc.map((e) => Map<String, dynamic>.from(e as Map)).toList(),
      receiptItems: rawItems
          .map(
              (e) => TransactionItemModel.fromJson(Map<String, dynamic>.from(e)))
          .toList(),
      lastSyncError: json['last_sync_error']?.toString(),
    );
  }
}
