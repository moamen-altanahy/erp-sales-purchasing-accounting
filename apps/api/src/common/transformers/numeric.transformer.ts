export const numeric = {
     to: (v: number) => v,
     from: (v: string | null) => (v === null ? null : parseFloat(v)),
};
