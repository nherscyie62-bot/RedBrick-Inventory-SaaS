import { Router, type IRouter } from "express";
import customers from "./customers";
import products from "./products";
import warehouses from "./warehouses";
import invoices from "./invoices";
import inventory from "./inventory";
import { moduleForApiRequest } from "../middlewares/moduleAccess";

const router = Router();
const resources: Record<string, { router: IRouter; path: string }> = {
  customers: { router: customers, path: "/customers" },
  products: { router: products, path: "/products" },
  warehouses: { router: warehouses, path: "/warehouses" },
  invoices: { router: invoices, path: "/invoices" },
  balances: { router: inventory, path: "/inventory/balances" },
};

// The global module guard runs first. Only exact GET lookup paths are forwarded;
// extra path segments, private tax audits and all writes are rejected.
router.use("/module-lookups", (req, res, next) => {
  const path = `/module-lookups${req.path}`;
  if (!moduleForApiRequest(path, req.method)) {
    res.status(403).json({ error: "This workflow lookup is not allowed" }); return;
  }
  const [, , resource, id] = req.path.split("/");
  const target = resources[resource];
  const originalUrl = req.url;
  req.url = `${target.path}${id ? `/${id}` : ""}`;
  target.router(req, res, (error?: unknown) => { req.url = originalUrl; next(error); });
});

export default router;
