// K-1523 カード「記録」（ui://kaname/card/log）の入口。K-1519 の作り手 build.mjs がこれを束ねて CARD_HTML.log にする
import { mountCard } from "../../build/mount";
import { LogCard } from "./log-card";
import "./log.css";

mountCard(LogCard);
