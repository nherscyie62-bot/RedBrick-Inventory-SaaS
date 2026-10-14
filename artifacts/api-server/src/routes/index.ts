import { Router, type IRouter } from "express";
import healthRouter from "./health";
import tenantRouter from "./tenant";
import dashboardRouter from "./dashboard";
import reportsRouter from "./reports";
import customersRouter from "./customers";
import productsRouter from "./products";
import warehousesRouter from "./warehouses";
import inventoryRouter from "./inventory";
import invoicesRouter from "./invoices";
import paymentsRouter from "./payments";
import statementsRouter from "./statements";
import returnsRouter from "./returns";
import writeoffsRouter from "./writeoffs";
import promotionsRouter from "./promotions";
import storageRouter from "./storage";
import { requireAuth } from "../middlewares/auth";

const router: IRouter = Router();

router.use(healthRouter);
router.use(requireAuth);
router.use(tenantRouter);
router.use(dashboardRouter);
router.use(reportsRouter);
router.use(customersRouter);
router.use(productsRouter);
router.use(warehousesRouter);
router.use(inventoryRouter);
router.use(invoicesRouter);
router.use(paymentsRouter);
router.use(statementsRouter);
router.use(returnsRouter);
router.use(writeoffsRouter);
router.use(promotionsRouter);
router.use(storageRouter);

export default router;
