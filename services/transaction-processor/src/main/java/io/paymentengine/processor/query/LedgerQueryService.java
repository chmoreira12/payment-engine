package io.paymentengine.processor.query;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class LedgerQueryService {

    private static final RowMapper<AccountSnapshot> ACCOUNT_MAPPER = (rs, row) ->
            new AccountSnapshot(rs.getObject("id", UUID.class), rs.getString("name"),
                    rs.getBoolean("active"), rs.getString("currency"), rs.getBigDecimal("balance").toPlainString());

    private final JdbcTemplate jdbc;

    public LedgerQueryService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public QueryPage<AccountSnapshot> accounts(int page, int size) {
        validate(page, size, null, null);
        var rows = jdbc.query("""
                SELECT id, name, active, currency, balance FROM accounts
                WHERE kind = 'CUSTOMER'
                ORDER BY id LIMIT ? OFFSET ?
                """, ACCOUNT_MAPPER, size + 1, (long) page * size);
        return QueryPage.of(rows, page, size);
    }

    public AccountSnapshot account(UUID id) {
        return jdbc.query("""
                SELECT id, name, active, currency, balance FROM accounts
                WHERE id = ? AND kind = 'CUSTOMER'
                """, ACCOUNT_MAPPER, id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Account not found"));
    }

    public QueryPage<StatementEntry> statement(UUID accountId, int page, int size,
                                               Instant from, Instant to, Direction direction) {
        validate(page, size, from, to);
        account(accountId);
        var sql = new StringBuilder("""
                SELECT journal_id, payment_id, kind, direction, counterparty_id, amount, currency, created_at
                FROM (
                    SELECT id AS journal_id, payment_id, kind, 'DEBIT' AS direction,
                           credit_account_id AS counterparty_id, amount, currency, created_at
                    FROM ledger_journal WHERE debit_account_id = ?
                    UNION ALL
                    SELECT id AS journal_id, payment_id, kind, 'CREDIT' AS direction,
                           debit_account_id AS counterparty_id, amount, currency, created_at
                    FROM ledger_journal WHERE credit_account_id = ?
                ) entries WHERE 1 = 1
                """);
        List<Object> args = new ArrayList<>();
        args.add(accountId);
        args.add(accountId);
        if (from != null) {
            sql.append(" AND created_at >= ?");
            args.add(Timestamp.from(from));
        }
        if (to != null) {
            sql.append(" AND created_at < ?");
            args.add(Timestamp.from(to));
        }
        if (direction != null) {
            sql.append(" AND direction = ?");
            args.add(direction.name());
        }
        sql.append(" ORDER BY created_at DESC, journal_id DESC LIMIT ? OFFSET ?");
        args.add(size + 1);
        args.add((long) page * size);
        var rows = jdbc.query(sql.toString(), (rs, row) -> new StatementEntry(
                rs.getObject("journal_id", UUID.class), rs.getObject("payment_id", UUID.class),
                rs.getString("kind"), rs.getString("direction"), rs.getObject("counterparty_id", UUID.class),
                rs.getBigDecimal("amount").toPlainString(), rs.getString("currency"),
                rs.getTimestamp("created_at").toInstant()), args.toArray());
        return QueryPage.of(rows, page, size);
    }

    private static void validate(int page, int size, Instant from, Instant to) {
        if (page < 0 || page > 10000 || size < 1 || size > 100
                || (from != null && to != null && !from.isBefore(to))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid page, size or date range");
        }
    }

    public enum Direction { DEBIT, CREDIT }
}
