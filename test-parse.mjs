import { parseSms } from './src/lib.js';
console.log(parseSms('تم استلام مبلغ ٢٠٠٫٣٧ جنيه من 0101234567 رقم العملية: AB12CD34EF'));
console.log(parseSms('You have received EGP 200.37 from 0101234567. Transaction ID: 9988776655'));
console.log(parseSms('Your OTP is 123456'));
