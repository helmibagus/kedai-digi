/** Data uji E2E bersama (seed + spec). Hanya untuk database lokal/CI. */
export const E2E = {
  totpSecret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  users: {
    admin: { email: "e2e-admin@kedaidigi.test", name: "Admin E2E", password: "AdminE2E-Kuat-123" },
    support: { email: "e2e-support@kedaidigi.test", name: "Support E2E", password: "SupportE2E-Kuat-123" },
    buyer: { email: "e2e-buyer@kedaidigi.test", name: "Budi E2E", password: "BuyerE2E-Kuat-123" },
    other: { email: "e2e-other@kedaidigi.test", name: "Sari E2E", password: "OtherE2E-Kuat-123" },
  },
  products: [
    { slug: "gmail-usa-e2e", name: "Gmail USA E2E", externalId: "2001", price: 20_000n },
    { slug: "snapchat-e2e", name: "Snapchat E2E", externalId: "2002", price: 15_000n },
  ],
} as const;
