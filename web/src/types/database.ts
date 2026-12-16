export type UserRole = "admin" | "kasir";
export type BusinessArea = "bar" | "roastery";
export type AssignedArea = "all" | "bar" | "roastery";
export type ItemType = "menu_product" | "raw_material" | "both";
export type BaseUnit = "pcs" | "gram" | "ml";
export type PaymentMethodType = "cash" | "qris" | "transfer";
export type OrderType =
  | "dine_in"
  | "takeaway"
  | "roastery_retail"
  | "roastery_wholesale";
export type StockMovementType =
  | "in"
  | "out"
  | "sale"
  | "roasting_in"
  | "roasting_out"
  | "transfer_in"
  | "transfer_out"
  | "adjustment"
  | "opname";

export interface Profile {
  id: string;
  full_name: string;
  role: UserRole;
  assigned_area: AssignedArea;
  created_at: string;
  updated_at: string;
}

export interface Category {
  id: string;
  area: BusinessArea;
  name: string;
  description: string | null;
  created_at: string;
}

export interface ItemUnit {
  id: string;
  item_id: string;
  unit_name: string;
  conversion_factor: number;
  sell_price: number;
  created_at?: string;
}

export interface ItemPriceTier {
  id: string;
  item_id: string;
  min_qty: number;
  price_per_unit: number;
  created_at?: string;
}

export interface ItemRecipe {
  id: string;
  parent_item_id: string;
  ingredient_item_id: string;
  qty_needed: number;
  ingredient?: Item;
}

export interface Item {
  id: string;
  area: BusinessArea;
  item_type: ItemType;
  sku: string;
  barcode: string | null;
  name: string;
  category_id: string | null;
  base_unit: BaseUnit;
  buy_price: number;
  sell_price: number;
  stock_qty: number;
  min_stock_alert: number;
  track_stock: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  category?: Category | null;
  units?: ItemUnit[];
  price_tiers?: ItemPriceTier[];
  recipes?: ItemRecipe[];
}

export interface RoastingBatch {
  id: string;
  batch_code: string;
  service_type?: "jasa_roasting" | "internal_production";
  roaster_name?: string;
  customer_name?: string | null;
  green_bean_id: string | null;
  green_bean_name?: string | null;
  density_g_l?: number | null;
  moisture_pct?: number | null;
  green_weight_gram: number;
  roasted_bean_id: string | null;
  roasted_weight_gram: number;
  weight_loss_pct: number;
  roast_level: string;
  charge_temp_c?: number | null;
  drop_temp_c?: number | null;
  first_crack_time?: string | null;
  roast_duration?: string | null;
  batch_count?: number;
  service_fee_per_batch?: number;
  total_service_fee?: number;
  roaster_fee_per_batch?: number;
  total_roaster_fee?: number;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  green_bean?: Item;
  roasted_bean?: Item;
  creator?: Profile;
}

export interface TransactionItem {
  id: string;
  transaction_id: string;
  item_id: string;
  unit_name: string;
  qty: number;
  conversion_factor: number;
  base_qty: number;
  unit_price: number;
  subtotal: number;
  buy_price_at_sale: number;
  item_notes: string | null;
  item?: Item;
}

export interface Transaction {
  id: string;
  area: BusinessArea;
  invoice_number: string;
  cashier_id: string | null;
  customer_name: string;
  order_type: OrderType;
  subtotal: number;
  discount: number;
  total_amount: number;
  payment_method: PaymentMethodType;
  amount_paid: number;
  change_amount: number;
  notes: string | null;
  created_at: string;
  cashier?: Profile;
  items?: TransactionItem[];
}

export interface StockMovement {
  id: string;
  area: BusinessArea;
  item_id: string;
  type: StockMovementType;
  qty_change: number;
  reference_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  item?: Item;
  creator?: Profile;
}

export type ActivityActionType =
  | "AUTH_LOGIN"
  | "AUTH_LOGOUT"
  | "AUTH_LOGIN_FAILED"
  | "ROLE_SWITCH"
  | "POS_CHECKOUT"
  | "POS_VOID"
  | "SHIFT_CHECKIN"
  | "SHIFT_SETTLEMENT"
  | "ITEM_CREATE"
  | "ITEM_UPDATE"
  | "ITEM_DELETE"
  | "CATEGORY_CREATE"
  | "BOM_UPDATE"
  | "UNITS_TIERS_UPDATE"
  | "STOCK_RESTOCK"
  | "STOCK_OUT"
  | "STOCK_OPNAME"
  | "ROASTING_BATCH"
  | "STOCK_TRANSFER"
  | "EXPENSE_CREATE"
  | "EXPENSE_UPDATE"
  | "EXPENSE_DELETE";

export interface UserActivityLog {
  id: string;
  user_id: string | null;
  user_email: string | null;
  user_name: string;
  user_role: string;
  area: string;
  action_type: ActivityActionType | string;
  action_label: string;
  entity_type: string | null;
  entity_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  device_info: string | null;
  user_agent: string | null;
  status: "success" | "failed" | "warning";
  created_at: string;
}

export interface CashierShift {
  id: string;
  area: BusinessArea;
  cashier_user_id: string | null;
  cashier_name: string;
  status: "open" | "closed";
  starting_cash: number;
  checkin_face_photo: string | null;
  checked_in_at: string;
  closed_at: string | null;
  closed_by_name: string | null;
  closing_face_photo: string | null;
  total_bills: number;
  total_items: number;
  total_cash: number;
  total_transfer: number;
  total_qris: number;
  total_omzet: number;
  expected_drawer_cash: number;
  actual_drawer_cash: number;
  cash_variance: number;
  closing_notes: string | null;
  created_at: string;
}

export type ExpenseArea = "bar" | "roastery" | "general";
export type ExpenseGroup = "opex" | "cogs_purchase" | "asset_prive";

export interface Expense {
  id: string;
  expense_date: string; // YYYY-MM-DD
  area: ExpenseArea;
  expense_group: ExpenseGroup;
  category_key: string;
  category_label: string;
  coa_code: string;
  payment_account: string;
  payment_account_label: string;
  amount: number;
  description: string;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at?: string;
}

