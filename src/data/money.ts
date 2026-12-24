export const cents = (n: number) => Math.round(n * 100) / 100;
export const sum = (list: number[]) => cents(list.reduce((a, b) => a + b, 0));
