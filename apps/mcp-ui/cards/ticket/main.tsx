// K-1520 Claude の中のカード「1 本を確かめる」の入口（K-1519 の束ね build.mjs が CARD_HTML.ticket にする）
import { mountCard } from "../../build/mount";
import { TicketCard } from "./ticket-card";

mountCard(TicketCard);
