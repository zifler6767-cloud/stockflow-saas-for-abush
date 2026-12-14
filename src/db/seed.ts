import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  brands,
  categories,
  customers,
  expenses,
  payments,
  phoneImeis,
  phoneUnits,
  products,
  productVariants,
  purchaseItems,
  purchases,
  saleItems,
  saleItemUnits,
  sales,
  stockBalances,
  stockMovements,
  stores,
  storeUsers,
  subscriptions,
  suppliers,
  users,
  warehouses,
} from './schema.ts';
import { convertCurrency } from '../lib/currency.ts';
import { getLatestExchangeRate } from '../services/fx.ts';

function makeUniqueImei(storeId: number, unitIndex: number, slot: 1 | 2): string {
  // 15 digits: 35 + 4-digit storeId + 6-digit unitIndex + 2-digit slot + 1 check digit
  const s = String(storeId).padStart(4, '0').slice(-4);
  const u = String(unitIndex).padStart(6, '0').slice(-6);
  const sl = slot === 1 ? '10' : '20';
  return `35${s}${u}${sl}9`;
}

export const SEED_CATEGORY_NAMES = [
  // Dedicated phone brand categories
  'iPhone',
  'Samsung',
  'Xiaomi / Redmi',
  'POCO',
  'Honor',
  'Realme',
  'Huawei',
  'Google Pixel',
  'OnePlus',
  'OPPO',
  'Vivo',
  'Nothing',
  'Tecno',
  'Infinix',
  'Motorola',
  'Boshqa brendlar',
  // Dedicated accessory categories
  'Chexollar',
  'Himoya oynalari',
  'Zaryadlovchilar',
  'Kabellar',
  'Quloqchinlar',
  'Powerbank',
] as const;

export const SEED_BRAND_NAMES = [
  'Apple',
  'Samsung',
  'Xiaomi',
  'Redmi',
  'POCO',
  'Honor',
  'Realme',
  'Huawei',
  'Google Pixel',
  'OnePlus',
  'OPPO',
  'Vivo',
  'Nothing',
  'Tecno',
  'Infinix',
  'Motorola',
  'Nokia / HMD',
  'Sony',
  'Asus',
  'Baseus',
  'Anker',
  'Hoco',
  'Spigen',
] as const;

interface SeedVariantSpec {
  sku: string;
  barcode: string;
  color: string;
  model: string;
  storage: string;
  cost: number;
  sell: number;
  currency: 'USD' | 'UZS';
  minStock: number;
  inStockQty: number;
  soldQty?: number;
  conditionNotes?: string;
}

interface SeedProductSpec {
  key: string;
  category: (typeof SEED_CATEGORY_NAMES)[number];
  brand: (typeof SEED_BRAND_NAMES)[number];
  name: string;
  productType: 'phone' | 'accessory';
  description: string;
  image: string;
  variants: SeedVariantSpec[];
}

const CATALOG_SPECS: SeedProductSpec[] = [
  // 1. Apple (iPhone)
  {
    key: 'iphone-16-pm',
    category: 'iPhone',
    brand: 'Apple',
    name: 'iPhone 16 Pro Max',
    productType: 'phone',
    description: '6.9" Super Retina XDR, A18 Pro, Dual SIM / eSIM flagman smartfon',
    image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
    variants: [
      {
        sku: 'APL-16PM-256-DST',
        barcode: '195949012101',
        color: 'Desert Titanium',
        model: 'iPhone 16 Pro Max',
        storage: '256 GB',
        cost: 1240,
        sell: 1380,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'APL-16PM-512-NAT',
        barcode: '195949012102',
        color: 'Natural Titanium',
        model: 'iPhone 16 Pro Max',
        storage: '512 GB',
        cost: 1420,
        sell: 1580,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'APL-16PM-1TB-BLK',
        barcode: '195949012103',
        color: 'Black Titanium',
        model: 'iPhone 16 Pro Max',
        storage: '1 TB',
        cost: 1610,
        sell: 1790,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'iphone-16-pro',
    category: 'iPhone',
    brand: 'Apple',
    name: 'iPhone 16 Pro',
    productType: 'phone',
    description: 'Rasmiy kafolatli Dual SIM / eSIM flagman smartfon',
    image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
    variants: [
      {
        sku: 'APL-16P-128-WHT',
        barcode: '195949012300',
        color: 'White Titanium',
        model: 'iPhone 16 Pro',
        storage: '128 GB',
        cost: 940,
        sell: 1070,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'APL-16P-256-BLK',
        barcode: '195949012301',
        color: 'Black Titanium',
        model: 'iPhone 16 Pro',
        storage: '256 GB',
        cost: 1020,
        sell: 1180,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
        soldQty: 1,
      },
      {
        sku: 'APL-16P-512-DST',
        barcode: '195949012302',
        color: 'Desert Titanium',
        model: 'iPhone 16 Pro',
        storage: '512 GB',
        cost: 1140,
        sell: 1320,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'iphone-15-pro',
    category: 'iPhone',
    brand: 'Apple',
    name: 'iPhone 15 Pro',
    productType: 'phone',
    description: 'A17 Pro, Titanium korpus, Action Button',
    image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
    variants: [
      {
        sku: 'APL-15P-128-BLU',
        barcode: '195949011501',
        color: 'Blue Titanium',
        model: 'iPhone 15 Pro',
        storage: '128 GB',
        cost: 810,
        sell: 930,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'APL-15P-256-NAT',
        barcode: '195949011502',
        color: 'Natural Titanium',
        model: 'iPhone 15 Pro',
        storage: '256 GB',
        cost: 890,
        sell: 1020,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'iphone-14',
    category: 'iPhone',
    brand: 'Apple',
    name: 'iPhone 14',
    productType: 'phone',
    description: 'A15 Bionic, OLED Super Retina, UZIMEI ro‘yxatdan o‘tgan',
    image: '/src/assets/images/product_iphone_16_pro_1797012056694.jpg',
    variants: [
      {
        sku: 'APL-14-128-MID',
        barcode: '195949011401',
        color: 'Midnight',
        model: 'iPhone 14',
        storage: '128 GB',
        cost: 560,
        sell: 645,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'APL-14-256-STL',
        barcode: '195949011402',
        color: 'Starlight',
        model: 'iPhone 14',
        storage: '256 GB',
        cost: 640,
        sell: 735,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 2. Samsung (Galaxy S, Z, A, M series)
  {
    key: 'galaxy-s25-ultra',
    category: 'Samsung',
    brand: 'Samsung',
    name: 'Galaxy S25 Ultra',
    productType: 'phone',
    description: 'Titanium korpus, S-Pen va 200MP kamera, Snapdragon 8 Elite',
    image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
    variants: [
      {
        sku: 'SAM-S25U-256-SLV',
        barcode: '880609512345',
        color: 'Titanium Silver',
        model: 'Galaxy S25 Ultra',
        storage: '256 GB',
        cost: 960,
        sell: 1120,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'SAM-S25U-512-BLK',
        barcode: '880609512346',
        color: 'Titanium Black',
        model: 'Galaxy S25 Ultra',
        storage: '512 GB',
        cost: 1080,
        sell: 1250,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'SAM-S25U-1TB-GRY',
        barcode: '880609512347',
        color: 'Titanium Gray',
        model: 'Galaxy S25 Ultra',
        storage: '1 TB',
        cost: 1240,
        sell: 1420,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'galaxy-z-fold6',
    category: 'Samsung',
    brand: 'Samsung',
    name: 'Galaxy Z Fold6',
    productType: 'phone',
    description: '7.6" buklanadigan Dynamic AMOLED 2X, Galaxy AI',
    image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
    variants: [
      {
        sku: 'SAM-ZF6-256-SLV',
        barcode: '880609520001',
        color: 'Silver Shadow',
        model: 'Galaxy Z Fold6',
        storage: '256 GB',
        cost: 1280,
        sell: 1460,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'SAM-ZF6-512-NVY',
        barcode: '880609520002',
        color: 'Navy',
        model: 'Galaxy Z Fold6',
        storage: '512 GB',
        cost: 1390,
        sell: 1580,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'galaxy-a55',
    category: 'Samsung',
    brand: 'Samsung',
    name: 'Galaxy A55 5G',
    productType: 'phone',
    description: 'Super AMOLED 120Hz, alyuminiy ramka, IP67 suvdan himoya',
    image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
    variants: [
      {
        sku: 'SAM-A55-128-ICE',
        barcode: '880609530001',
        color: 'Awesome Iceblue',
        model: 'Galaxy A55 5G',
        storage: '128 GB',
        cost: 295,
        sell: 355,
        currency: 'USD',
        minStock: 2,
        inStockQty: 3,
      },
      {
        sku: 'SAM-A55-256-NVY',
        barcode: '880609530002',
        color: 'Awesome Navy',
        model: 'Galaxy A55 5G',
        storage: '256 GB',
        cost: 335,
        sell: 399,
        currency: 'USD',
        minStock: 2,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'galaxy-m35',
    category: 'Samsung',
    brand: 'Samsung',
    name: 'Galaxy M35 5G',
    productType: 'phone',
    description: '6000mAh uzoq muddatli batareya, 120Hz Super AMOLED',
    image: '/src/assets/images/product_galaxy_s25_ultra_1797012056887.jpg',
    variants: [
      {
        sku: 'SAM-M35-128-DBL',
        barcode: '880609540001',
        color: 'Dark Blue',
        model: 'Galaxy M35 5G',
        storage: '128 GB',
        cost: 225,
        sell: 275,
        currency: 'USD',
        minStock: 2,
        inStockQty: 2,
      },
      {
        sku: 'SAM-M35-256-MBL',
        barcode: '880609540002',
        color: 'Moonlight Blue',
        model: 'Galaxy M35 5G',
        storage: '256 GB',
        cost: 255,
        sell: 310,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 3. Xiaomi / Redmi
  {
    key: 'xiaomi-15-ultra',
    category: 'Xiaomi / Redmi',
    brand: 'Xiaomi',
    name: 'Xiaomi 15 Ultra',
    productType: 'phone',
    description: 'Leica 200MP periskop kamera, Snapdragon 8 Elite, HyperOS 2',
    image: '',
    variants: [
      {
        sku: 'XIA-15U-512-BLK',
        barcode: '694181271501',
        color: 'Obsidian Black',
        model: 'Xiaomi 15 Ultra',
        storage: '512 GB',
        cost: 1050,
        sell: 1210,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'XIA-15U-1TB-SLV',
        barcode: '694181271502',
        color: 'Silver Chrome',
        model: 'Xiaomi 15 Ultra',
        storage: '1 TB',
        cost: 1190,
        sell: 1360,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'xiaomi-14t-pro',
    category: 'Xiaomi / Redmi',
    brand: 'Xiaomi',
    name: 'Xiaomi 14T Pro',
    productType: 'phone',
    description: 'Leica Summilux optika, 120W HyperCharge, Dimensity 9300+',
    image: '',
    variants: [
      {
        sku: 'XIA-14TP-256-GRY',
        barcode: '694181271401',
        color: 'Titan Gray',
        model: 'Xiaomi 14T Pro',
        storage: '256 GB',
        cost: 530,
        sell: 620,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'XIA-14TP-512-BLK',
        barcode: '694181271402',
        color: 'Titan Black',
        model: 'Xiaomi 14T Pro',
        storage: '512 GB',
        cost: 595,
        sell: 690,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'redmi-note-14-pro-plus',
    category: 'Xiaomi / Redmi',
    brand: 'Redmi',
    name: 'Redmi Note 14 Pro+ 5G',
    productType: 'phone',
    description: '200MP OIS kamera, 120W tezkor zaryad, IP68 himoya',
    image: '',
    variants: [
      {
        sku: 'RED-N14PP-256-PRP',
        barcode: '694181274101',
        color: 'Lavender Purple',
        model: 'Redmi Note 14 Pro+ 5G',
        storage: '256 GB',
        cost: 345,
        sell: 410,
        currency: 'USD',
        minStock: 2,
        inStockQty: 3,
      },
      {
        sku: 'RED-N14PP-512-BLK',
        barcode: '694181274102',
        color: 'Midnight Black',
        model: 'Redmi Note 14 Pro+ 5G',
        storage: '512 GB',
        cost: 395,
        sell: 465,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'redmi-14c',
    category: 'Xiaomi / Redmi',
    brand: 'Redmi',
    name: 'Redmi 14C',
    productType: 'phone',
    description: 'Ommabop byudjet model, 6.88" 120Hz ekran, 5160mAh',
    image: '',
    variants: [
      {
        sku: 'RED-14C-128-GRN',
        barcode: '694181274201',
        color: 'Sage Green',
        model: 'Redmi 14C',
        storage: '128 GB',
        cost: 105,
        sell: 135,
        currency: 'USD',
        minStock: 2,
        inStockQty: 3,
      },
      {
        sku: 'RED-14C-256-BLU',
        barcode: '694181274202',
        color: 'Starry Blue',
        model: 'Redmi 14C',
        storage: '256 GB',
        cost: 125,
        sell: 158,
        currency: 'USD',
        minStock: 2,
        inStockQty: 2,
      },
    ],
  },

  // 4. POCO
  {
    key: 'poco-f6-pro',
    category: 'POCO',
    brand: 'POCO',
    name: 'POCO F6 Pro',
    productType: 'phone',
    description: 'Snapdragon 8 Gen 2, WQHD+ Flow AMOLED 120Hz, 120W',
    image: '',
    variants: [
      {
        sku: 'POC-F6P-256-BLK',
        barcode: '694181276101',
        color: 'Black',
        model: 'POCO F6 Pro',
        storage: '256 GB',
        cost: 415,
        sell: 485,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'POC-F6P-512-WHT',
        barcode: '694181276102',
        color: 'White',
        model: 'POCO F6 Pro',
        storage: '512 GB',
        cost: 465,
        sell: 540,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'poco-x7-pro',
    category: 'POCO',
    brand: 'POCO',
    name: 'POCO X7 Pro',
    productType: 'phone',
    description: 'Dimensity 8400-Ultra, 6000mAh Si/C batareya, 90W',
    image: '',
    variants: [
      {
        sku: 'POC-X7P-256-YLW',
        barcode: '694181276201',
        color: 'Yellow Black',
        model: 'POCO X7 Pro',
        storage: '256 GB',
        cost: 310,
        sell: 370,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'POC-X7P-512-OBS',
        barcode: '694181276202',
        color: 'Obsidian',
        model: 'POCO X7 Pro',
        storage: '512 GB',
        cost: 355,
        sell: 420,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 5. Honor
  {
    key: 'honor-magic7-pro',
    category: 'Honor',
    brand: 'Honor',
    name: 'Honor Magic7 Pro',
    productType: 'phone',
    description: 'Snapdragon 8 Elite, 200MP AI Falcon kamera, 100W',
    image: '',
    variants: [
      {
        sku: 'HON-M7P-512-GRY',
        barcode: '693652085101',
        color: 'Lunar Shadow Grey',
        model: 'Honor Magic7 Pro',
        storage: '512 GB',
        cost: 920,
        sell: 1070,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'HON-M7P-1TB-BLU',
        barcode: '693652085102',
        color: 'Breeze Blue',
        model: 'Honor Magic7 Pro',
        storage: '1 TB',
        cost: 1040,
        sell: 1200,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'honor-200-pro',
    category: 'Honor',
    brand: 'Honor',
    name: 'Honor 200 Pro',
    productType: 'phone',
    description: 'Harcourt portret studiya kamerasi, 100W + 66W simsiz',
    image: '',
    variants: [
      {
        sku: 'HON-200P-256-CYN',
        barcode: '693652085201',
        color: 'Ocean Cyan',
        model: 'Honor 200 Pro',
        storage: '256 GB',
        cost: 490,
        sell: 575,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'HON-200P-512-BLK',
        barcode: '693652085202',
        color: 'Black',
        model: 'Honor 200 Pro',
        storage: '512 GB',
        cost: 545,
        sell: 635,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'honor-x9c',
    category: 'Honor',
    brand: 'Honor',
    name: 'Honor X9c',
    productType: 'phone',
    description: 'Zarbga chidamli korpus, 6600mAh Si/C batareya',
    image: '',
    variants: [
      {
        sku: 'HON-X9C-256-PRP',
        barcode: '693652085301',
        color: 'Titanium Purple',
        model: 'Honor X9c',
        storage: '256 GB',
        cost: 275,
        sell: 335,
        currency: 'USD',
        minStock: 2,
        inStockQty: 3,
      },
    ],
  },

  // 6. Realme
  {
    key: 'realme-gt7-pro',
    category: 'Realme',
    brand: 'Realme',
    name: 'Realme GT 7 Pro',
    productType: 'phone',
    description: 'Snapdragon 8 Elite, 6500mAh Titan batareya, 120W',
    image: '',
    variants: [
      {
        sku: 'RLM-GT7P-256-ORG',
        barcode: '694176445101',
        color: 'Mars Orange',
        model: 'Realme GT 7 Pro',
        storage: '256 GB',
        cost: 610,
        sell: 710,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'RLM-GT7P-512-GRY',
        barcode: '694176445102',
        color: 'Galaxy Grey',
        model: 'Realme GT 7 Pro',
        storage: '512 GB',
        cost: 675,
        sell: 780,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'realme-13-pro-plus',
    category: 'Realme',
    brand: 'Realme',
    name: 'Realme 13 Pro+',
    productType: 'phone',
    description: 'Sony LYT-701 + periskop zum, AMOLED 120Hz',
    image: '',
    variants: [
      {
        sku: 'RLM-13PP-256-GLD',
        barcode: '694176445201',
        color: 'Monet Gold',
        model: 'Realme 13 Pro+',
        storage: '256 GB',
        cost: 330,
        sell: 395,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'RLM-13PP-512-GRN',
        barcode: '694176445202',
        color: 'Emerald Green',
        model: 'Realme 13 Pro+',
        storage: '512 GB',
        cost: 375,
        sell: 445,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 7. Huawei
  {
    key: 'huawei-pura-70-ultra',
    category: 'Huawei',
    brand: 'Huawei',
    name: 'Huawei Pura 70 Ultra',
    productType: 'phone',
    description: '1-dyuymli chiquvchi XMAGE kamera, Kunlun Glass',
    image: '',
    variants: [
      {
        sku: 'HUA-P70U-512-BRN',
        barcode: '694210312101',
        color: 'Mocha Brown',
        model: 'Huawei Pura 70 Ultra',
        storage: '512 GB',
        cost: 980,
        sell: 1140,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'HUA-P70U-1TB-GRN',
        barcode: '694210312102',
        color: 'Chanson Green',
        model: 'Huawei Pura 70 Ultra',
        storage: '1 TB',
        cost: 1120,
        sell: 1290,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'huawei-nova-12s',
    category: 'Huawei',
    brand: 'Huawei',
    name: 'Huawei Nova 12s',
    productType: 'phone',
    description: '60MP ultra-keng selfi kamera, 6.88mm ingichka korpus',
    image: '',
    variants: [
      {
        sku: 'HUA-N12S-256-BLU',
        barcode: '694210312201',
        color: 'Frost Blue',
        model: 'Huawei Nova 12s',
        storage: '256 GB',
        cost: 320,
        sell: 385,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 8. Google Pixel
  {
    key: 'pixel-9-pro-xl',
    category: 'Google Pixel',
    brand: 'Google Pixel',
    name: 'Google Pixel 9 Pro XL',
    productType: 'phone',
    description: 'Tensor G4, Super Actua LTPO OLED, 7 yil OS yangilanishi',
    image: '',
    variants: [
      {
        sku: 'PIX-9PXL-256-HZL',
        barcode: '840244709101',
        color: 'Hazel',
        model: 'Google Pixel 9 Pro XL',
        storage: '256 GB',
        cost: 910,
        sell: 1060,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'PIX-9PXL-512-OBS',
        barcode: '840244709102',
        color: 'Obsidian',
        model: 'Google Pixel 9 Pro XL',
        storage: '512 GB',
        cost: 1020,
        sell: 1180,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'pixel-8a',
    category: 'Google Pixel',
    brand: 'Google Pixel',
    name: 'Google Pixel 8a',
    productType: 'phone',
    description: 'Tensor G3, 120Hz Actua displey, AI kamera',
    image: '',
    variants: [
      {
        sku: 'PIX-8A-128-BAY',
        barcode: '840244708201',
        color: 'Bay Blue',
        model: 'Google Pixel 8a',
        storage: '128 GB',
        cost: 390,
        sell: 465,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'PIX-8A-256-PRC',
        barcode: '840244708202',
        color: 'Porcelain',
        model: 'Google Pixel 8a',
        storage: '256 GB',
        cost: 440,
        sell: 520,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 9. OnePlus
  {
    key: 'oneplus-13',
    category: 'OnePlus',
    brand: 'OnePlus',
    name: 'OnePlus 13',
    productType: 'phone',
    description: 'Hasselblad kamera, Snapdragon 8 Elite, 6000mAh + 100W',
    image: '',
    variants: [
      {
        sku: 'ONP-13-256-OCN',
        barcode: '692181562801',
        color: 'Midnight Ocean',
        model: 'OnePlus 13',
        storage: '256 GB',
        cost: 730,
        sell: 850,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'ONP-13-512-DWN',
        barcode: '692181562802',
        color: 'Arctic Dawn',
        model: 'OnePlus 13',
        storage: '512 GB',
        cost: 820,
        sell: 950,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'oneplus-nord-4',
    category: 'OnePlus',
    brand: 'OnePlus',
    name: 'OnePlus Nord 4',
    productType: 'phone',
    description: 'Unibody metall korpus, Snapdragon 7+ Gen 3, 100W',
    image: '',
    variants: [
      {
        sku: 'ONP-N4-256-SLV',
        barcode: '692181562901',
        color: 'Mercurial Silver',
        model: 'OnePlus Nord 4',
        storage: '256 GB',
        cost: 365,
        sell: 435,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'ONP-N4-512-GRN',
        barcode: '692181562902',
        color: 'Oasis Green',
        model: 'OnePlus Nord 4',
        storage: '512 GB',
        cost: 415,
        sell: 490,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },

  // 10. OPPO
  {
    key: 'oppo-find-x8-pro',
    category: 'OPPO',
    brand: 'OPPO',
    name: 'OPPO Find X8 Pro',
    productType: 'phone',
    description: 'Qo‘sh periskop Hasselblad kamera, Dimensity 9400',
    image: '',
    variants: [
      {
        sku: 'OPP-FX8P-512-BLK',
        barcode: '693216935101',
        color: 'Space Black',
        model: 'OPPO Find X8 Pro',
        storage: '512 GB',
        cost: 860,
        sell: 995,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'oppo-reno12-pro',
    category: 'OPPO',
    brand: 'OPPO',
    name: 'OPPO Reno12 Pro',
    productType: 'phone',
    description: 'AI portret kamerasi, 80W SuperVOOC, 50MP telefoto',
    image: '',
    variants: [
      {
        sku: 'OPP-R12P-256-SLV',
        barcode: '693216935201',
        color: 'Nebula Silver',
        model: 'OPPO Reno12 Pro',
        storage: '256 GB',
        cost: 395,
        sell: 470,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'OPP-R12P-512-BRN',
        barcode: '693216935202',
        color: 'Space Brown',
        model: 'OPPO Reno12 Pro',
        storage: '512 GB',
        cost: 445,
        sell: 525,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 11. Vivo
  {
    key: 'vivo-x200-pro',
    category: 'Vivo',
    brand: 'Vivo',
    name: 'Vivo X200 Pro',
    productType: 'phone',
    description: 'ZEISS 200MP APO telefoto, Dimensity 9400, 6000mAh',
    image: '',
    variants: [
      {
        sku: 'VIV-X200P-512-GRY',
        barcode: '693511789101',
        color: 'Titanium Gray',
        model: 'Vivo X200 Pro',
        storage: '512 GB',
        cost: 840,
        sell: 975,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'vivo-v40',
    category: 'Vivo',
    brand: 'Vivo',
    name: 'Vivo V40',
    productType: 'phone',
    description: 'ZEISS Aura Light portret, 5500mAh, IP68 himoya',
    image: '',
    variants: [
      {
        sku: 'VIV-V40-256-SLV',
        barcode: '693511789201',
        color: 'Stellar Silver',
        model: 'Vivo V40',
        storage: '256 GB',
        cost: 370,
        sell: 440,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'VIV-V40-512-PRP',
        barcode: '693511789202',
        color: 'Nebula Purple',
        model: 'Vivo V40',
        storage: '512 GB',
        cost: 420,
        sell: 495,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },

  // 12. Nothing / CMF
  {
    key: 'nothing-phone-2a-plus',
    category: 'Nothing',
    brand: 'Nothing',
    name: 'Nothing Phone (2a) Plus',
    productType: 'phone',
    description: 'Glyph interfeysi, Nothing OS, 50MP uchta sensor',
    image: '',
    variants: [
      {
        sku: 'NTH-2AP-256-GRY',
        barcode: '697443422101',
        color: 'Metallic Grey',
        model: 'Nothing Phone (2a) Plus',
        storage: '256 GB',
        cost: 335,
        sell: 405,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'cmf-phone-1',
    category: 'Nothing',
    brand: 'Nothing',
    name: 'CMF Phone 1',
    productType: 'phone',
    description: 'Nothing ekotizimi, almashinuvchi orqa qopqoq, 120Hz AMOLED',
    image: '',
    variants: [
      {
        sku: 'NTH-CMF1-128-ORG',
        barcode: '697443422201',
        color: 'Orange',
        model: 'CMF Phone 1',
        storage: '128 GB',
        cost: 195,
        sell: 245,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'NTH-CMF1-256-BLK',
        barcode: '697443422202',
        color: 'Black',
        model: 'CMF Phone 1',
        storage: '256 GB',
        cost: 225,
        sell: 280,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 13. Tecno
  {
    key: 'tecno-camon-30-pro',
    category: 'Tecno',
    brand: 'Tecno',
    name: 'Tecno Camon 30 Pro 5G',
    productType: 'phone',
    description: 'Sony IMX890 OIS kamera, 144Hz AMOLED, 70W Ultra Charge',
    image: '',
    variants: [
      {
        sku: 'TEC-C30P-256-BLK',
        barcode: '489494702101',
        color: 'Iceland Basalt',
        model: 'Tecno Camon 30 Pro 5G',
        storage: '256 GB',
        cost: 285,
        sell: 345,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'TEC-C30P-512-SLV',
        barcode: '489494702102',
        color: 'Alps Snowy Silver',
        model: 'Tecno Camon 30 Pro 5G',
        storage: '512 GB',
        cost: 325,
        sell: 390,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'tecno-spark-30-pro',
    category: 'Tecno',
    brand: 'Tecno',
    name: 'Tecno Spark 30 Pro',
    productType: 'phone',
    description: '108MP asosiy kamera, 120Hz AMOLED, Helio G100',
    image: '',
    variants: [
      {
        sku: 'TEC-S30P-128-OBS',
        barcode: '489494702201',
        color: 'Obsidian Edge',
        model: 'Tecno Spark 30 Pro',
        storage: '128 GB',
        cost: 145,
        sell: 185,
        currency: 'USD',
        minStock: 2,
        inStockQty: 2,
      },
      {
        sku: 'TEC-S30P-256-WHT',
        barcode: '489494702202',
        color: 'Arctic Glow',
        model: 'Tecno Spark 30 Pro',
        storage: '256 GB',
        cost: 165,
        sell: 210,
        currency: 'USD',
        minStock: 2,
        inStockQty: 2,
      },
    ],
  },

  // 14. Infinix
  {
    key: 'infinix-zero-40-5g',
    category: 'Infinix',
    brand: 'Infinix',
    name: 'Infinix Zero 40 5G',
    productType: 'phone',
    description: 'GoPro rejimi, 4K 60fps old va orqa kamera, 144Hz AMOLED',
    image: '',
    variants: [
      {
        sku: 'INF-Z40-256-VLT',
        barcode: '489518079101',
        color: 'Violet Garden',
        model: 'Infinix Zero 40 5G',
        storage: '256 GB',
        cost: 270,
        sell: 330,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'INF-Z40-512-TIT',
        barcode: '489518079102',
        color: 'Moving Titanium',
        model: 'Infinix Zero 40 5G',
        storage: '512 GB',
        cost: 310,
        sell: 375,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'infinix-note-40-pro',
    category: 'Infinix',
    brand: 'Infinix',
    name: 'Infinix Note 40 Pro',
    productType: 'phone',
    description: 'MagCharge 20W simsiz, 70W tezkor zaryad, JBL dinamiklar',
    image: '',
    variants: [
      {
        sku: 'INF-N40P-256-GRN',
        barcode: '489518079201',
        color: 'Vintage Green',
        model: 'Infinix Note 40 Pro',
        storage: '256 GB',
        cost: 215,
        sell: 265,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 15. Motorola
  {
    key: 'motorola-edge-50-ultra',
    category: 'Motorola',
    brand: 'Motorola',
    name: 'Motorola Edge 50 Ultra',
    productType: 'phone',
    description: '125W TurboPower, Pantone kamera, tabiiy yog‘och orqa panel',
    image: '',
    variants: [
      {
        sku: 'MOT-E50U-512-WOD',
        barcode: '840023271101',
        color: 'Nordic Wood',
        model: 'Motorola Edge 50 Ultra',
        storage: '512 GB',
        cost: 680,
        sell: 790,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'MOT-E50U-1TB-PCH',
        barcode: '840023271102',
        color: 'Peach Fuzz',
        model: 'Motorola Edge 50 Ultra',
        storage: '1 TB',
        cost: 760,
        sell: 880,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'motorola-razr-50-ultra',
    category: 'Motorola',
    brand: 'Motorola',
    name: 'Motorola Razr 50 Ultra',
    productType: 'phone',
    description: '4.0" tashqi pOLED ekran, buklanadigan flagman',
    image: '',
    variants: [
      {
        sku: 'MOT-R50U-512-BLU',
        barcode: '840023271201',
        color: 'Midnight Blue',
        model: 'Motorola Razr 50 Ultra',
        storage: '512 GB',
        cost: 810,
        sell: 940,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // 16. Boshqa brendlar (Nokia / HMD, Sony Xperia, Asus ROG & Zenfone)
  {
    key: 'hmd-skyline',
    category: 'Boshqa brendlar',
    brand: 'Nokia / HMD',
    name: 'HMD Skyline (Nokia)',
    productType: 'phone',
    description: 'Gen2 oson ta’mirlanadigan dizayn, Qi2 magnit zaryad, 108MP',
    image: '',
    variants: [
      {
        sku: 'HMD-SKY-256-BLK',
        barcode: '643840909101',
        color: 'Twisted Black',
        model: 'HMD Skyline',
        storage: '256 GB',
        cost: 370,
        sell: 440,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'nokia-xr21',
    category: 'Boshqa brendlar',
    brand: 'Nokia / HMD',
    name: 'Nokia XR21 5G',
    productType: 'phone',
    description: 'MIL-STD-810H va IP69K mustahkam korpus',
    image: '',
    variants: [
      {
        sku: 'NOK-XR21-128-GRN',
        barcode: '643840909201',
        color: 'Pine Green',
        model: 'Nokia XR21 5G',
        storage: '128 GB',
        cost: 320,
        sell: 385,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },
  {
    key: 'sony-xperia-1-vi',
    category: 'Boshqa brendlar',
    brand: 'Sony',
    name: 'Sony Xperia 1 VI',
    productType: 'phone',
    description: 'Alpha optik zum 85-170mm, 3.5mm Hi-Res audio, microSD uyasi',
    image: '',
    variants: [
      {
        sku: 'SNY-X1V6-256-KHK',
        barcode: '458977165101',
        color: 'Khaki Green',
        model: 'Sony Xperia 1 VI',
        storage: '256 GB',
        cost: 1020,
        sell: 1180,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'SNY-X1V6-512-BLK',
        barcode: '458977165102',
        color: 'Black',
        model: 'Sony Xperia 1 VI',
        storage: '512 GB',
        cost: 1120,
        sell: 1290,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'asus-rog-phone-9',
    category: 'Boshqa brendlar',
    brand: 'Asus',
    name: 'Asus ROG Phone 9',
    productType: 'phone',
    description: 'Snapdragon 8 Elite, 185Hz AMOLED, AirTrigger geymer tugmalari',
    image: '',
    variants: [
      {
        sku: 'ASU-ROG9-256-BLK',
        barcode: '471138775101',
        color: 'Phantom Black',
        model: 'Asus ROG Phone 9',
        storage: '256 GB',
        cost: 890,
        sell: 1030,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
      {
        sku: 'ASU-ROG9-512-WHT',
        barcode: '471138775102',
        color: 'Storm White',
        model: 'Asus ROG Phone 9',
        storage: '512 GB',
        cost: 990,
        sell: 1140,
        currency: 'USD',
        minStock: 1,
        inStockQty: 1,
      },
    ],
  },
  {
    key: 'asus-zenfone-11-ultra',
    category: 'Boshqa brendlar',
    brand: 'Asus',
    name: 'Asus Zenfone 11 Ultra',
    productType: 'phone',
    description: '6-axis Gimbal OIS kamera, 5500mAh, Snapdragon 8 Gen 3',
    image: '',
    variants: [
      {
        sku: 'ASU-ZF11U-256-BLK',
        barcode: '471138775201',
        color: 'Eternal Black',
        model: 'Asus Zenfone 11 Ultra',
        storage: '256 GB',
        cost: 690,
        sell: 800,
        currency: 'USD',
        minStock: 1,
        inStockQty: 2,
      },
    ],
  },

  // Dedicated Accessory Categories (All 6 categories)
  {
    key: 'acc-magsafe-case',
    category: 'Chexollar',
    brand: 'Apple',
    name: 'MagSafe Silicone Case',
    productType: 'accessory',
    description: 'Magnit halqali yumshoq himoya g‘ilofi',
    image: '/src/assets/images/product_magsafe_case_1797012056597.jpg',
    variants: [
      {
        sku: 'ACC-CASE-16P-SLT',
        barcode: '460112233445',
        color: 'Matte Slate',
        model: 'iPhone 16 Pro',
        storage: '',
        cost: 140000,
        sell: 240000,
        currency: 'UZS',
        minStock: 5,
        inStockQty: 14,
      },
    ],
  },
  {
    key: 'acc-spigen-s25u-case',
    category: 'Chexollar',
    brand: 'Spigen',
    name: 'Spigen Ultra Hybrid MagFit',
    productType: 'accessory',
    description: 'Zarbga chidamli shaffof MagFit g‘ilofi',
    image: '',
    variants: [
      {
        sku: 'SPG-CASE-S25U-CLR',
        barcode: '880989675101',
        color: 'Crystal Clear',
        model: 'Galaxy S25 Ultra',
        storage: '',
        cost: 165000,
        sell: 290000,
        currency: 'UZS',
        minStock: 4,
        inStockQty: 11,
      },
    ],
  },
  {
    key: 'acc-hoco-glass',
    category: 'Himoya oynalari',
    brand: 'Hoco',
    name: 'Hoco 9H Privacy Tempered Glass',
    productType: 'accessory',
    description: 'Antishpion himoya oynasi',
    image: '',
    variants: [
      {
        sku: 'HOC-GLS-16P-PRV',
        barcode: '693147478901',
        color: 'Qora ramka',
        model: 'iPhone 16 / 16 Pro',
        storage: '',
        cost: 35000,
        sell: 85000,
        currency: 'UZS',
        minStock: 10,
        inStockQty: 22,
      },
    ],
  },
  {
    key: 'acc-baseus-s25-glass',
    category: 'Himoya oynalari',
    brand: 'Baseus',
    name: 'Baseus Crystal Anti-Dust Glass',
    productType: 'accessory',
    description: 'O‘rnatish ramkali to‘liq ekran himoya oynasi',
    image: '',
    variants: [
      {
        sku: 'BAS-GLS-S25U-CLR',
        barcode: '693217260401',
        color: 'Shaffof',
        model: 'Galaxy S25 Ultra / S24 Ultra',
        storage: '',
        cost: 42000,
        sell: 95000,
        currency: 'UZS',
        minStock: 8,
        inStockQty: 18,
      },
    ],
  },
  {
    key: 'acc-anker-gan-65w',
    category: 'Zaryadlovchilar',
    brand: 'Anker',
    name: 'Anker 65W GaN Prime + USB-C',
    productType: 'accessory',
    description: 'Tezkor quvvatlash adapteri va o‘rilgan kabel to‘plami',
    image: '/src/assets/images/product_gan_charger_1797012056892.jpg',
    variants: [
      {
        sku: 'ANK-GAN-65W-WHT',
        barcode: '848061012345',
        color: 'Oq / Alyuminiy',
        model: '65W GaN + Type-C',
        storage: '',
        cost: 28,
        sell: 45,
        currency: 'USD',
        minStock: 4,
        inStockQty: 8,
      },
    ],
  },
  {
    key: 'acc-apple-20w',
    category: 'Zaryadlovchilar',
    brand: 'Apple',
    name: 'Apple 20W USB-C Power Adapter',
    productType: 'accessory',
    description: 'Original iPhone / iPad tezkor quvvatlash adapteri',
    image: '',
    variants: [
      {
        sku: 'APL-CHG-20W-WHT',
        barcode: '194252157101',
        color: 'Oq',
        model: 'iPhone 14 / 15 / 16 seriyasi',
        storage: '',
        cost: 14,
        sell: 24,
        currency: 'USD',
        minStock: 6,
        inStockQty: 16,
      },
    ],
  },
  {
    key: 'acc-baseus-cable-100w',
    category: 'Kabellar',
    brand: 'Baseus',
    name: 'Baseus Crystal Shine USB-C 100W (2m)',
    productType: 'accessory',
    description: 'Neylon o‘rimli tezkor PD 100W Type-C kabel',
    image: '',
    variants: [
      {
        sku: 'BAS-CBL-100W-BLK',
        barcode: '693217260501',
        color: 'Qora',
        model: 'Universal USB-C (iPhone 15/16, Android)',
        storage: '',
        cost: 48000,
        sell: 95000,
        currency: 'UZS',
        minStock: 10,
        inStockQty: 25,
      },
    ],
  },
  {
    key: 'acc-airpods-pro-2',
    category: 'Quloqchinlar',
    brand: 'Apple',
    name: 'AirPods Pro 2 (USB-C)',
    productType: 'accessory',
    description: 'H2 chip, faol shovqinni bosish (ANC), MagSafe USB-C quti',
    image: '/src/assets/images/product_airpods_pro_1797238229691.jpg',
    variants: [
      {
        sku: 'APL-APD-PRO2-WHT',
        barcode: '195949052101',
        color: 'Oq',
        model: 'iPhone / Apple ekotizimi',
        storage: '',
        cost: 185,
        sell: 235,
        currency: 'USD',
        minStock: 3,
        inStockQty: 7,
      },
    ],
  },
  {
    key: 'acc-galaxy-buds3-pro',
    category: 'Quloqchinlar',
    brand: 'Samsung',
    name: 'Galaxy Buds3 Pro',
    productType: 'accessory',
    description: '24-bit Hi-Fi audio, moslashuvchan ANC, Blade Lights',
    image: '',
    variants: [
      {
        sku: 'SAM-BUD-3P-SLV',
        barcode: '880609571101',
        color: 'Silver',
        model: 'Samsung Galaxy / Android',
        storage: '',
        cost: 145,
        sell: 195,
        currency: 'USD',
        minStock: 2,
        inStockQty: 5,
      },
    ],
  },
  {
    key: 'acc-baseus-powerbank',
    category: 'Powerbank',
    brand: 'Baseus',
    name: 'Baseus Bipow 20000mAh 22.5W',
    productType: 'accessory',
    description: 'Raqamli displeyli ko‘chma quvvatlagich',
    image: '',
    variants: [
      {
        sku: 'BAS-PB-20K-BLK',
        barcode: '693217260123',
        color: 'Qora',
        model: '20000 mAh Universal',
        storage: '',
        cost: 260000,
        sell: 390000,
        currency: 'UZS',
        minStock: 5,
        inStockQty: 3, // Low stock alert (3 <= 5)
      },
    ],
  },
  {
    key: 'acc-anker-prime-pb',
    category: 'Powerbank',
    brand: 'Anker',
    name: 'Anker Prime 27650mAh 250W',
    productType: 'accessory',
    description: 'Noutbuk va smartfonlar uchun 250W PD 3.1 quvvatlagich',
    image: '',
    variants: [
      {
        sku: 'ANK-PB-27K-BLK',
        barcode: '848061019901',
        color: 'Space Black',
        model: 'MacBook / Flagman smartfonlar',
        storage: '',
        cost: 115,
        sell: 155,
        currency: 'USD',
        minStock: 2,
        inStockQty: 4,
      },
    ],
  },
];

export async function seedStoreData(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  storeId: number,
  ownerUserId: number | null,
  rateStr: string,
) {
  // Warehouse
  const [wh] = await tx
    .insert(warehouses)
    .values({
      storeId,
      name: 'Markaziy ombor (Malika)',
      address: 'Toshkent sh., Malika savdo majmuasi, B-14',
    })
    .returning();

  // Strictly separated phone brand & accessory categories
  const insertedCats = await tx
    .insert(categories)
    .values(SEED_CATEGORY_NAMES.map((name) => ({ storeId, name })))
    .returning();
  const catMap = new Map(insertedCats.map((c) => [c.name, c.id]));

  // Brands
  const insertedBrands = await tx
    .insert(brands)
    .values(SEED_BRAND_NAMES.map((name) => ({ storeId, name })))
    .returning();
  const brandMap = new Map(insertedBrands.map((b) => [b.name, b.id]));

  // Suppliers & Customers
  const [supDubai] = await tx
    .insert(suppliers)
    .values({
      storeId,
      name: 'SmartDistro Tashkent',
      phone: '+998 90 912 44 00',
      address: 'Toshkent, Abu Saxiy B-blok',
    })
    .returning();

  await tx.insert(suppliers).values({
    storeId,
    name: 'Global Mobile Wholesale',
    phone: '+998 97 701 88 22',
    address: 'Toshkent, Malika bozori A-12',
  });

  const [custAlisher] = await tx
    .insert(customers)
    .values({
      storeId,
      name: 'Alisher Karimov',
      phone: '+998 90 123 45 67',
      notes: 'Doimiy VIP mijoz',
    })
    .returning();

  const [custMadina] = await tx
    .insert(customers)
    .values({
      storeId,
      name: 'Madina Rahimova',
      phone: '+998 93 555 21 90',
      notes: 'Muddatli to‘lov bo‘yicha shartnoma',
    })
    .returning();

  // Compute initial purchase total
  let purchaseTotalUsd = 0;
  for (const prodSpec of CATALOG_SPECS) {
    for (const vSpec of prodSpec.variants) {
      const totalQty = vSpec.inStockQty + (vSpec.soldQty ?? 0);
      const unitUsd =
        vSpec.currency === 'USD'
          ? vSpec.cost
          : Number(convertCurrency(vSpec.cost, 'UZS', rateStr).amountUsd);
      purchaseTotalUsd += unitUsd * totalQty;
    }
  }
  const purchaseConv = convertCurrency(purchaseTotalUsd.toFixed(2), 'USD', rateStr);

  const [purch] = await tx
    .insert(purchases)
    .values({
      storeId,
      warehouseId: wh.id,
      supplierId: supDubai.id,
      invoiceNumber: 'PR-2026-001',
      originalAmount: purchaseConv.originalAmount,
      originalCurrency: 'USD',
      exchangeRate: rateStr,
      totalAmountUzs: purchaseConv.amountUzs,
      totalAmountUsd: purchaseConv.amountUsd,
      status: 'received',
      notes: 'Boshlang‘ich barcha brendlar va aksessuarlar ombor kirimi',
      createdBy: ownerUserId,
    })
    .returning();

  // Insert products, variants, purchaseItems, phoneUnits, phoneImeis, stockBalances, stockMovements
  const insertedProducts = await tx
    .insert(products)
    .values(
      CATALOG_SPECS.map((p) => ({
        storeId,
        categoryId: catMap.get(p.category)!,
        brandId: brandMap.get(p.brand)!,
        name: p.name,
        productType: p.productType,
        description: p.description,
        image: p.image,
      })),
    )
    .returning();

  const variantValues: Array<{
    spec: SeedVariantSpec;
    prodSpec: SeedProductSpec;
    costConv: ReturnType<typeof convertCurrency>;
    sellConv: ReturnType<typeof convertCurrency>;
    productId: number;
  }> = [];

  for (let i = 0; i < CATALOG_SPECS.length; i++) {
    const prodSpec = CATALOG_SPECS[i];
    const prodRow = insertedProducts[i];
    for (const vSpec of prodSpec.variants) {
      variantValues.push({
        spec: vSpec,
        prodSpec,
        costConv: convertCurrency(vSpec.cost, vSpec.currency, rateStr),
        sellConv: convertCurrency(vSpec.sell, vSpec.currency, rateStr),
        productId: prodRow.id,
      });
    }
  }

  const insertedVariants = await tx
    .insert(productVariants)
    .values(
      variantValues.map((item) => ({
        storeId,
        productId: item.productId,
        sku: item.spec.sku,
        barcode: item.spec.barcode,
        color: item.spec.color,
        model: item.spec.model,
        storage: item.spec.storage,
        costPriceUzs: item.costConv.amountUzs,
        costPriceUsd: item.costConv.amountUsd,
        sellingPriceUzs: item.sellConv.amountUzs,
        sellingPriceUsd: item.sellConv.amountUsd,
        priceCurrency: item.spec.currency,
        minStock: item.spec.minStock,
      })),
    )
    .returning();

  const variantBySku = new Map<string, (typeof insertedVariants)[number]>();
  for (const vr of insertedVariants) variantBySku.set(vr.sku, vr);

  // Batch insert purchaseItems for phones (plus accessories)
  const piRowsToInsert = variantValues.map((item) => {
    const totalQty = item.spec.inStockQty + (item.spec.soldQty ?? 0);
    const subConv = convertCurrency(item.spec.cost * totalQty, item.spec.currency, rateStr);
    const vr = variantBySku.get(item.spec.sku)!;
    return {
      storeId,
      purchaseId: purch.id,
      variantId: vr.id,
      quantity: totalQty,
      originalUnitCost: item.costConv.originalAmount,
      originalCurrency: item.spec.currency,
      unitCostUzs: item.costConv.amountUzs,
      unitCostUsd: item.costConv.amountUsd,
      subtotalUzs: subConv.amountUzs,
      subtotalUsd: subConv.amountUsd,
    };
  });

  const insertedPi = await tx.insert(purchaseItems).values(piRowsToInsert).returning();
  const piByVariantId = new Map(insertedPi.map((pi) => [pi.variantId, pi.id]));

  // Build phoneUnits list
  const unitRowsToInsert: Array<{
    storeId: number;
    warehouseId: number;
    variantId: number;
    purchaseItemId: number;
    status: 'in_stock' | 'sold';
    costUzs: string;
    costUsd: string;
    conditionNotes: string;
  }> = [];

  for (const item of variantValues) {
    if (item.prodSpec.productType !== 'phone') continue;
    const vr = variantBySku.get(item.spec.sku)!;
    const piId = piByVariantId.get(vr.id)!;
    const soldCount = item.spec.soldQty ?? 0;

    for (let s = 0; s < soldCount; s++) {
      unitRowsToInsert.push({
        storeId,
        warehouseId: wh.id,
        variantId: vr.id,
        purchaseItemId: piId,
        status: 'sold',
        costUzs: item.costConv.amountUzs,
        costUsd: item.costConv.amountUsd,
        conditionNotes: item.spec.conditionNotes ?? 'Yangi · Sealed Box',
      });
    }
    for (let k = 0; k < item.spec.inStockQty; k++) {
      unitRowsToInsert.push({
        storeId,
        warehouseId: wh.id,
        variantId: vr.id,
        purchaseItemId: piId,
        status: 'in_stock',
        costUzs: item.costConv.amountUzs,
        costUsd: item.costConv.amountUsd,
        conditionNotes: item.spec.conditionNotes ?? 'Yangi · Sealed Box',
      });
    }
  }

  const insertedUnits = await tx.insert(phoneUnits).values(unitRowsToInsert).returning();

  const imeiRows: Array<{
    storeId: number;
    phoneUnitId: number;
    imei: string;
    slotLabel: string;
  }> = [];
  let soldUnitId: number | null = null;

  for (let i = 0; i < insertedUnits.length; i++) {
    const u = insertedUnits[i];
    if (u.status === 'sold' && soldUnitId === null) {
      soldUnitId = u.id;
    }
    imeiRows.push(
      {
        storeId,
        phoneUnitId: u.id,
        imei: makeUniqueImei(storeId, i + 1, 1),
        slotLabel: 'IMEI1',
      },
      {
        storeId,
        phoneUnitId: u.id,
        imei: makeUniqueImei(storeId, i + 1, 2),
        slotLabel: 'IMEI2',
      },
    );
  }
  await tx.insert(phoneImeis).values(imeiRows);

  // Stock Balances & Purchase Movements
  await tx.insert(stockBalances).values(
    variantValues.map((item) => {
      const vr = variantBySku.get(item.spec.sku)!;
      return {
        storeId,
        warehouseId: wh.id,
        variantId: vr.id,
        quantity: item.spec.inStockQty,
      };
    }),
  );

  await tx.insert(stockMovements).values(
    variantValues.map((item) => {
      const vr = variantBySku.get(item.spec.sku)!;
      const totalIn = item.spec.inStockQty + (item.spec.soldQty ?? 0);
      return {
        storeId,
        warehouseId: wh.id,
        variantId: vr.id,
        movementType: 'purchase_in',
        quantityDelta: totalIn,
        referenceType: 'purchase',
        referenceId: purch.id,
        notes: 'Kirim: PR-2026-001',
        createdBy: ownerUserId,
      };
    }),
  );

  // Key variants for initial demo sales
  const vIpBlack = variantBySku.get('APL-16P-256-BLK')!;
  const vCaseBlack = variantBySku.get('ACC-CASE-16P-SLT')!;
  const vGan = variantBySku.get('ANK-GAN-65W-WHT')!;
  const vGlass = variantBySku.get('HOC-GLS-16P-PRV')!;

  // Seed Sale #1 (Mixed Payment + Debt)
  const saleTotalUzs = Number(vIpBlack.sellingPriceUzs) + Number(vCaseBlack.sellingPriceUzs);
  const paidCashUzs = 8000000;
  const paidCardUzs = 4000000;
  const paidTotalUzs = paidCashUzs + paidCardUzs;
  const dueUzs = Math.max(0, saleTotalUzs - paidTotalUzs);

  const saleTotalConv = convertCurrency(saleTotalUzs, 'UZS', rateStr);
  const salePaidConv = convertCurrency(paidTotalUzs, 'UZS', rateStr);
  const saleDueConv = convertCurrency(dueUzs, 'UZS', rateStr);

  const [sale1] = await tx
    .insert(sales)
    .values({
      storeId,
      warehouseId: wh.id,
      customerId: custMadina.id,
      invoiceNumber: 'SF-2026-1001',
      subtotalUzs: saleTotalConv.amountUzs,
      discountUzs: '0.00',
      totalAmountUzs: saleTotalConv.amountUzs,
      paidAmountUzs: salePaidConv.amountUzs,
      dueAmountUzs: saleDueConv.amountUzs,
      totalAmountUsd: saleTotalConv.amountUsd,
      paidAmountUsd: salePaidConv.amountUsd,
      dueAmountUsd: saleDueConv.amountUsd,
      originalCurrency: 'UZS',
      exchangeRate: rateStr,
      status: 'completed',
      notes: 'Aralash to‘lov (naqd + karta) va qisman qarz',
      soldBy: ownerUserId,
    })
    .returning();

  const [siPhone] = await tx
    .insert(saleItems)
    .values({
      storeId,
      saleId: sale1.id,
      variantId: vIpBlack.id,
      quantity: 1,
      unitPriceUzs: vIpBlack.sellingPriceUzs,
      unitCostUzs: vIpBlack.costPriceUzs,
      discountUzs: '0.00',
      subtotalUzs: vIpBlack.sellingPriceUzs,
      unitPriceUsd: vIpBlack.sellingPriceUsd,
      unitCostUsd: vIpBlack.costPriceUsd,
      subtotalUsd: vIpBlack.sellingPriceUsd,
    })
    .returning();

  if (soldUnitId) {
    await tx.insert(saleItemUnits).values({
      storeId,
      saleItemId: siPhone.id,
      phoneUnitId: soldUnitId,
    });
    await tx.insert(stockMovements).values({
      storeId,
      warehouseId: wh.id,
      variantId: vIpBlack.id,
      phoneUnitId: soldUnitId,
      movementType: 'sale_out',
      quantityDelta: -1,
      referenceType: 'sale',
      referenceId: sale1.id,
      notes: 'Sotuv: SF-2026-1001',
      createdBy: ownerUserId,
    });
  }

  await tx.insert(saleItems).values({
    storeId,
    saleId: sale1.id,
    variantId: vCaseBlack.id,
    quantity: 1,
    unitPriceUzs: vCaseBlack.sellingPriceUzs,
    unitCostUzs: vCaseBlack.costPriceUzs,
    discountUzs: '0.00',
    subtotalUzs: vCaseBlack.sellingPriceUzs,
    unitPriceUsd: vCaseBlack.sellingPriceUsd,
    unitCostUsd: vCaseBlack.costPriceUsd,
    subtotalUsd: vCaseBlack.sellingPriceUsd,
  });

  const cashConv = convertCurrency(paidCashUzs, 'UZS', rateStr);
  const cardConv = convertCurrency(paidCardUzs, 'UZS', rateStr);
  await tx.insert(payments).values([
    {
      storeId,
      saleId: sale1.id,
      customerId: custMadina.id,
      amount: cashConv.originalAmount,
      currency: 'UZS',
      amountUzs: cashConv.amountUzs,
      amountUsd: cashConv.amountUsd,
      exchangeRate: rateStr,
      paymentMethod: 'cash',
      paymentDirection: 'incoming',
      notes: 'Boshlang‘ich naqd to‘lov',
      createdBy: ownerUserId,
    },
    {
      storeId,
      saleId: sale1.id,
      customerId: custMadina.id,
      amount: cardConv.originalAmount,
      currency: 'UZS',
      amountUzs: cardConv.amountUzs,
      amountUsd: cardConv.amountUsd,
      exchangeRate: rateStr,
      paymentMethod: 'card',
      paymentDirection: 'incoming',
      notes: 'Uzcard/Humo terminal',
      createdBy: ownerUserId,
    },
  ]);

  // Seed Sale #2 (Paid in full)
  const s2TotalConv = convertCurrency(
    Number(vGan.sellingPriceUzs) * 2 + Number(vGlass.sellingPriceUzs),
    'UZS',
    rateStr,
  );
  const [sale2] = await tx
    .insert(sales)
    .values({
      storeId,
      warehouseId: wh.id,
      customerId: custAlisher.id,
      invoiceNumber: 'SF-2026-1002',
      subtotalUzs: s2TotalConv.amountUzs,
      discountUzs: '0.00',
      totalAmountUzs: s2TotalConv.amountUzs,
      paidAmountUzs: s2TotalConv.amountUzs,
      dueAmountUzs: '0.00',
      totalAmountUsd: s2TotalConv.amountUsd,
      paidAmountUsd: s2TotalConv.amountUsd,
      dueAmountUsd: '0.00',
      originalCurrency: 'UZS',
      exchangeRate: rateStr,
      status: 'completed',
      notes: 'To‘liq karta orqali to‘langan',
      soldBy: ownerUserId,
    })
    .returning();

  await tx.insert(saleItems).values([
    {
      storeId,
      saleId: sale2.id,
      variantId: vGan.id,
      quantity: 2,
      unitPriceUzs: vGan.sellingPriceUzs,
      unitCostUzs: vGan.costPriceUzs,
      discountUzs: '0.00',
      subtotalUzs: convertCurrency(Number(vGan.sellingPriceUzs) * 2, 'UZS', rateStr).amountUzs,
      unitPriceUsd: vGan.sellingPriceUsd,
      unitCostUsd: vGan.costPriceUsd,
      subtotalUsd: convertCurrency(Number(vGan.sellingPriceUsd) * 2, 'USD', rateStr).amountUsd,
    },
    {
      storeId,
      saleId: sale2.id,
      variantId: vGlass.id,
      quantity: 1,
      unitPriceUzs: vGlass.sellingPriceUzs,
      unitCostUzs: vGlass.costPriceUzs,
      discountUzs: '0.00',
      subtotalUzs: vGlass.sellingPriceUzs,
      unitPriceUsd: vGlass.sellingPriceUsd,
      unitCostUsd: vGlass.costPriceUsd,
      subtotalUsd: vGlass.sellingPriceUsd,
    },
  ]);

  await tx.insert(payments).values({
    storeId,
    saleId: sale2.id,
    customerId: custAlisher.id,
    amount: s2TotalConv.originalAmount,
    currency: 'UZS',
    amountUzs: s2TotalConv.amountUzs,
    amountUsd: s2TotalConv.amountUsd,
    exchangeRate: rateStr,
    paymentMethod: 'card',
    paymentDirection: 'incoming',
    notes: 'To‘liq to‘lov',
    createdBy: ownerUserId,
  });

  // Seed Expenses
  const expConv = convertCurrency(120, 'USD', rateStr);
  await tx.insert(expenses).values({
    storeId,
    title: 'Kuryer va reklama xarajatlari (Kunlik)',
    category: 'Marketing',
    originalAmount: expConv.originalAmount,
    originalCurrency: 'USD',
    exchangeRate: rateStr,
    amountUzs: expConv.amountUzs,
    amountUsd: expConv.amountUsd,
    expenseDate: new Date().toISOString().slice(0, 10),
    createdBy: ownerUserId,
  });

  // Subscription
  const endsAt = new Date();
  endsAt.setDate(endsAt.getDate() + 30);
  await tx.insert(subscriptions).values({
    storeId,
    planName: 'Pro',
    status: 'active',
    monthlyPriceUsd: '29.00',
    endsAt,
  });

  // Initial Audit Log
  await tx.insert(auditLogs).values({
    storeId,
    userId: ownerUserId,
    action: 'store.initialized',
    entityType: 'store',
    entityId: storeId,
    summary:
      "CosmoTech do'koni barcha smartfon brendlari, IMEI bazasi va aksessuar kategoriyalari bilan ishga tushirildi.",
    newValues: {
      storeName: 'CosmoTech',
      exchangeRate: rateStr,
      variantsCount: insertedVariants.length,
      phoneUnitsCount: insertedUnits.length,
    },
  });
}

// Upgrades an existing pre-v2 store cleanly in-place if it still uses legacy 'Smartfonlar'
export async function upgradeStoreCatalogIfLegacy(storeId: number): Promise<void> {
  const existingCats = await db.select().from(categories).where(eq(categories.storeId, storeId));
  if (existingCats.some((c) => c.name === 'Google Pixel')) {
    return;
  }

  const rateInfo = await getLatestExchangeRate();
  const rateStr = rateInfo.rate;

  await db.transaction(async (tx) => {
    const curCats = await tx.select().from(categories).where(eq(categories.storeId, storeId));
    if (curCats.some((c) => c.name === 'Google Pixel')) return;

    const catMap = new Map(curCats.map((c) => [c.name, c.id]));
    const missingCats = SEED_CATEGORY_NAMES.filter((name) => !catMap.has(name));
    if (missingCats.length > 0) {
      const addedCats = await tx
        .insert(categories)
        .values(missingCats.map((name) => ({ storeId, name })))
        .returning();
      for (const c of addedCats) catMap.set(c.name, c.id);
    }

    const curBrands = await tx.select().from(brands).where(eq(brands.storeId, storeId));
    const brandMap = new Map(curBrands.map((b) => [b.name, b.id]));
    const missingBrands = SEED_BRAND_NAMES.filter((name) => !brandMap.has(name));
    if (missingBrands.length > 0) {
      const addedBrands = await tx
        .insert(brands)
        .values(missingBrands.map((name) => ({ storeId, name })))
        .returning();
      for (const b of addedBrands) brandMap.set(b.name, b.id);
    }

    // Reassign legacy 'Smartfonlar' products into dedicated brand categories
    const legacyCatId = catMap.get('Smartfonlar');
    const curProds = await tx.select().from(products).where(eq(products.storeId, storeId));
    const brandNameById = new Map(
      Array.from(brandMap.entries()).map(([name, id]) => [id, name]),
    );

    if (legacyCatId) {
      for (const p of curProds) {
        if (p.categoryId === legacyCatId) {
          const bName = brandNameById.get(p.brandId) ?? '';
          const targetCatName =
            bName === 'Apple'
              ? 'iPhone'
              : bName === 'Samsung'
                ? 'Samsung'
                : bName === 'Xiaomi' || bName === 'Redmi'
                  ? 'Xiaomi / Redmi'
                  : 'Boshqa brendlar';
          const targetCatId = catMap.get(targetCatName);
          if (targetCatId) {
            await tx.update(products).set({ categoryId: targetCatId }).where(eq(products.id, p.id));
          }
        }
      }
      await tx.delete(categories).where(eq(categories.id, legacyCatId));
    }

    const [wh] = await tx.select().from(warehouses).where(eq(warehouses.storeId, storeId)).limit(1);
    if (!wh) return;

    const existingVars = await tx.select().from(productVariants).where(eq(productVariants.storeId, storeId));
    const existingSkuSet = new Set(existingVars.map((v) => v.sku));
    const prodByName = new Map(curProds.map((p) => [p.name, p]));

    const existingUnits = await tx.select().from(phoneUnits).where(eq(phoneUnits.storeId, storeId));
    let nextUnitCounter = existingUnits.length + 100;

    const existingPurchases = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.storeId, storeId))
      .limit(1);
    let fallbackPurchaseId = existingPurchases[0]?.id;
    if (!fallbackPurchaseId) {
      const [sup] = await tx.select().from(suppliers).where(eq(suppliers.storeId, storeId)).limit(1);
      if (sup) {
        const [pRow] = await tx
          .insert(purchases)
          .values({
            storeId,
            warehouseId: wh.id,
            supplierId: sup.id,
            invoiceNumber: 'PR-2026-CAT',
            originalAmount: '0.00',
            originalCurrency: 'USD',
            exchangeRate: rateStr,
            totalAmountUzs: '0.00',
            totalAmountUsd: '0.00',
            status: 'received',
            notes: 'Katalog kengaytirish kirimi',
          })
          .returning();
        fallbackPurchaseId = pRow.id;
      }
    }

    for (const prodSpec of CATALOG_SPECS) {
      const missingVars = prodSpec.variants.filter((v) => !existingSkuSet.has(v.sku));
      if (missingVars.length === 0) continue;

      let prodRow = prodByName.get(prodSpec.name);
      if (!prodRow) {
        const [createdProd] = await tx
          .insert(products)
          .values({
            storeId,
            categoryId: catMap.get(prodSpec.category)!,
            brandId: brandMap.get(prodSpec.brand)!,
            name: prodSpec.name,
            productType: prodSpec.productType,
            description: prodSpec.description,
            image: prodSpec.image,
          })
          .returning();
        prodRow = createdProd;
        prodByName.set(prodSpec.name, createdProd);
      }

      for (const vSpec of missingVars) {
        const costConv = convertCurrency(vSpec.cost, vSpec.currency, rateStr);
        const sellConv = convertCurrency(vSpec.sell, vSpec.currency, rateStr);

        const [vr] = await tx
          .insert(productVariants)
          .values({
            storeId,
            productId: prodRow.id,
            sku: vSpec.sku,
            barcode: vSpec.barcode,
            color: vSpec.color,
            model: vSpec.model,
            storage: vSpec.storage,
            costPriceUzs: costConv.amountUzs,
            costPriceUsd: costConv.amountUsd,
            sellingPriceUzs: sellConv.amountUzs,
            sellingPriceUsd: sellConv.amountUsd,
            priceCurrency: vSpec.currency,
            minStock: vSpec.minStock,
          })
          .returning();

        await tx.insert(stockBalances).values({
          storeId,
          warehouseId: wh.id,
          variantId: vr.id,
          quantity: vSpec.inStockQty,
        });

        let piId: number | null = null;
        if (fallbackPurchaseId) {
          const subConv = convertCurrency(vSpec.cost * vSpec.inStockQty, vSpec.currency, rateStr);
          const [pi] = await tx
            .insert(purchaseItems)
            .values({
              storeId,
              purchaseId: fallbackPurchaseId,
              variantId: vr.id,
              quantity: vSpec.inStockQty,
              originalUnitCost: costConv.originalAmount,
              originalCurrency: vSpec.currency,
              unitCostUzs: costConv.amountUzs,
              unitCostUsd: costConv.amountUsd,
              subtotalUzs: subConv.amountUzs,
              subtotalUsd: subConv.amountUsd,
            })
            .returning();
          piId = pi.id;
        }

        if (prodSpec.productType === 'phone') {
          for (let k = 0; k < vSpec.inStockQty; k++) {
            nextUnitCounter += 1;
            const [unit] = await tx
              .insert(phoneUnits)
              .values({
                storeId,
                warehouseId: wh.id,
                variantId: vr.id,
                purchaseItemId: piId,
                status: 'in_stock',
                costUzs: costConv.amountUzs,
                costUsd: costConv.amountUsd,
                conditionNotes: vSpec.conditionNotes ?? 'Yangi · Sealed Box',
              })
              .returning();

            await tx.insert(phoneImeis).values([
              {
                storeId,
                phoneUnitId: unit.id,
                imei: makeUniqueImei(storeId, nextUnitCounter, 1),
                slotLabel: 'IMEI1',
              },
              {
                storeId,
                phoneUnitId: unit.id,
                imei: makeUniqueImei(storeId, nextUnitCounter, 2),
                slotLabel: 'IMEI2',
              },
            ]);
          }
        }
      }
    }
  });
}

let demoStorePromise: Promise<number> | null = null;

export async function ensurePublicDemoStore(): Promise<number> {
  const existing = await db
    .select()
    .from(stores)
    .where(eq(stores.slug, 'cosmotech-public-demo'))
    .limit(1);

  if (existing.length > 0) {
    await upgradeStoreCatalogIfLegacy(existing[0].id);
    return existing[0].id;
  }

  if (demoStorePromise) return demoStorePromise;

  demoStorePromise = (async () => {
    const rateInfo = await getLatestExchangeRate();

    return db.transaction(async (tx) => {
      const again = await tx
        .select()
        .from(stores)
        .where(eq(stores.slug, 'cosmotech-public-demo'))
        .limit(1);
      if (again.length > 0) return again[0].id;

      const [store] = await tx
        .insert(stores)
        .values({
          name: 'CosmoTech',
          slug: 'cosmotech-public-demo',
          phone: '+998 71 200 45 00',
          address: 'Toshkent sh., Malika savdo majmuasi, B-14',
          baseCurrency: 'UZS',
          timezone: 'Asia/Tashkent',
        })
        .returning();

      await seedStoreData(tx, store.id, null, rateInfo.rate);
      return store.id;
    });
  })().finally(() => {
    demoStorePromise = null;
  });

  return demoStorePromise;
}

export async function ensureUserAndWorkspace(
  uid: string,
  email: string,
  name: string,
  avatarUrl: string,
) {
  const rateInfo = await getLatestExchangeRate();

  const [upsertedUser] = await db
    .insert(users)
    .values({
      uid,
      email,
      name: name || email.split('@')[0] || 'Foydalanuvchi',
      avatarUrl: avatarUrl || '/src/assets/images/avatar_store_owner_1797012057534.jpg',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email,
        name: name || email.split('@')[0] || 'Foydalanuvchi',
        updatedAt: new Date(),
      },
    })
    .returning();

  const memberships = await db
    .select({
      membershipId: storeUsers.id,
      role: storeUsers.role,
      status: storeUsers.status,
      store: stores,
    })
    .from(storeUsers)
    .innerJoin(stores, eq(storeUsers.storeId, stores.id))
    .where(eq(storeUsers.userId, upsertedUser.id));

  if (memberships.length > 0) {
    for (const m of memberships) {
      await upgradeStoreCatalogIfLegacy(m.store.id);
    }
    return {
      user: upsertedUser,
      stores: memberships.map((m) => ({
        ...m.store,
        role: m.role,
        membershipStatus: m.status,
      })),
    };
  }

  // Provision an isolated CosmoTech workspace for the newly signed-in user
  const created = await db.transaction(async (tx) => {
    const slug = `cosmotech-u${upsertedUser.id}`;
    const [newStore] = await tx
      .insert(stores)
      .values({
        name: 'CosmoTech',
        slug,
        phone: '+998 90 900 12 34',
        address: 'Toshkent sh., Malika savdo majmuasi, B-14',
        baseCurrency: 'UZS',
        timezone: 'Asia/Tashkent',
      })
      .returning();

    await tx.insert(storeUsers).values({
      storeId: newStore.id,
      userId: upsertedUser.id,
      role: 'owner',
      status: 'active',
    });

    await seedStoreData(tx, newStore.id, upsertedUser.id, rateInfo.rate);

    return {
      ...newStore,
      role: 'owner',
      membershipStatus: 'active',
    };
  });

  return {
    user: upsertedUser,
    stores: [created],
  };
}
