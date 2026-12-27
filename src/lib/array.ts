// 必ずあるはずの値だけに使う。欠けていた時に undefined や NaN が広がる前に、読み出した場所で止める。
export function nth<T>(a: ArrayLike<T>, i: number): T {
  const v = a[i];
  if (v === undefined) throw new RangeError(`配列の ${i} 番目が無い（長さ ${a.length}）`);
  return v;
}

export function lookup<T>(o: Readonly<Record<string, T>>, k: string | number): T {
  const v = o[k];
  if (v === undefined) throw new RangeError(`表に ${k} が無い`);
  return v;
}

export function must<T>(v: T | null | undefined, what = '値'): T {
  if (v === null || v === undefined) throw new TypeError(`${what}が無い`);
  return v;
}
