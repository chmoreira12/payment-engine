"""Real Chromium acceptance after smoke.py on a disposable stack."""
import os
import re
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:8080"


def main():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(BASE + "/transactions")
        expect(page.locator("html")).to_have_attribute("lang", "pt-BR")
        expect(page.get_by_role("heading", name="Entrar")).to_be_visible()
        page.get_by_label("Usuário").fill("local-demo")
        page.get_by_label("Senha").fill(os.environ["DEMO_OPERATOR_PASSWORD"])
        page.get_by_role("button", name=re.compile("Entrar")).click()
        expect(page.get_by_role("heading", name="Visão geral financeira")).to_be_visible(timeout=30000)
        expect(page.get_by_text("Conciliação consistente", exact=True)).to_be_visible(timeout=30000)
        nav = page.get_by_role("navigation", name="Navegação principal")
        nav.get_by_role("link", name="Transações").click()
        expect(page.get_by_role("heading", name="Transações", exact=True)).to_be_visible()
        expect(page.get_by_text("1 registro(s)", exact=False)).to_be_visible(timeout=20000)
        page.get_by_role("button", name="Conta A → B").click()
        page.get_by_label("Valor (BRL)").fill("7.00")
        with page.expect_response(lambda response: response.request.method == "POST"
                                  and response.url.endswith("/payment-api/api/v1/payments")) as accepted:
            page.get_by_role("button", name="Enviar pagamento").click()
        response = accepted.value
        assert response.status == 202
        payment_id = response.json()["id"]
        assert re.fullmatch(r"[0-9a-f-]{36}", payment_id)
        detail = page.locator("section.panel").filter(has=page.get_by_role("heading", name="Detalhes do pagamento"))
        expect(detail.get_by_text(payment_id, exact=True)).to_be_visible()
        expect(detail.locator("[data-status=COMPLETED]")).to_be_visible(timeout=30000)
        expect(page.get_by_role("row").filter(has_text=payment_id)).to_contain_text("Concluído", timeout=20000)
        nav.get_by_role("link", name="Contas e livro-razão").click()
        expect(page.get_by_role("heading", name="Contas e livro-razão")).to_be_visible()
        for account, balance, direction in (("A", "R$ 988,00", "Débito"), ("B", "R$ 12,00", "Crédito")):
            page.get_by_role("button", name=re.compile("Conta de demonstração " + account)).click()
            expect(page.locator(".balance strong")).to_have_text(balance, timeout=20000)
            row = page.get_by_role("row").filter(has_text=payment_id)
            expect(row).to_contain_text(direction, timeout=20000)
            expect(row).to_contain_text("R$ 7,00")
        nav.get_by_role("link", name="Painel de controle").click()
        expect(page.get_by_text("Conciliação consistente", exact=True)).to_be_visible(timeout=20000)
        page.get_by_role("button", name="Sair").click()
        expect(page.get_by_role("heading", name="Entrar")).to_be_visible()
        page.goto(BASE + "/accounts")
        expect(page.get_by_role("heading", name="Entrar")).to_be_visible()
        assert not errors, errors
        context.close()
        browser.close()
    print("PASS: Chromium login, guarded routes, payment submission, terminal projection, debit/credit journal, balances, reconciliation and logout", flush=True)


if __name__ == "__main__":
    main()
