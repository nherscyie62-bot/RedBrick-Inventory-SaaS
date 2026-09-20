import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tenantRouter from "./tenant";
import dashboardRouter from "./dashboard";
import customersRouter from "./customers";
import productsRouter from "./products";
import warehousesRouter from "./warehouses";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(requireAuth);
router.use(tenantRouter);
router.use(dashboardRouter);
router.use(customersRouter);
router.use(productsRouter);
router.use(warehousesRouter);

export default router;
