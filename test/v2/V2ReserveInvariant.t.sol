// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ImdChristmasTreeV2 as Tree} from "../../src/v2/ImdChristmasTreeV2.sol";
import {ForceEther} from "./ImdChristmasTreeV2.t.sol";

contract V2ReserveModel is Test {
    uint256 private constant ACTORS = 12;
    uint16 private constant SLOTS = 16;
    address private constant BENEFICIARY = address(0xBEEF);
    address private constant JUDGE = address(0xF00D);

    struct Purchase {
        uint16 slot;
        uint8 kind;
        uint24 color;
        string wish;
        address buyer;
    }

    Tree private immutable tree;
    uint256 private immutable deadline;
    uint256 private immutable timeout;
    bool private immutable deferred;
    uint16[10] private shares = [uint16(3333), 0, 1111, 0, 0, 0, 0, 5556, 0, 0];
    uint256[7] private prices = [uint256(1), 2, 3, 5, 8, 12, 20];

    Purchase[] private purchases;
    Tree.Wish[] private entries;
    mapping(uint16 => bool) private occupied;
    mapping(address => uint16[]) private slots;
    mapping(address => bool) private entered;
    mapping(address => uint256) private contribution;
    mapping(address => uint256) private credit;
    uint256 private gifts;
    uint256 private surplus;
    uint256 private phase;
    bool private settled;
    bool private declared;
    bool private refundCredited;

    constructor(Tree.FailureRule rule) {
        tree = new Tree(BENEFICIARY);
        deadline = block.timestamp + 10;
        timeout = deadline + 10;
        deferred = rule == Tree.FailureRule.RefundAtSettlementEnd;
        vm.startPrank(BENEFICIARY);
        tree.setJudge(JUDGE);
        tree.setDeadline(deadline);
        tree.setSettlementWindow(10);
        tree.setFailureRule(rule);
        tree.setWinnerSharesBps(shares);
        tree.setJudgingPolicy(sha256("local criteria"), "");
        tree.setSlotData(1, sha256("local slots"));
        tree.freezeTerms();
        tree.launch();
        vm.stopPrank();
    }

    function buy(uint8 buyerSeed, uint8 referrerSeed, uint16 slotSeed, uint8 kindSeed, bool withWish) external {
        address buyer = actor(buyerSeed);
        address referrer = referrerSeed % 4 == 0 ? address(0) : actor(referrerSeed);
        uint16 slot = slotSeed % SLOTS;
        uint8 kind = kindSeed % 7 + 1;
        uint24 color = uint24(slotSeed);
        uint256 payment = prices[kind - 1] * 0.001 ether;
        string memory wish = withWish ? "purchase entry" : "";

        vm.deal(buyer, payment);
        vm.prank(buyer);
        if (phase != 0) vm.expectRevert(Tree.NotOpen.selector);
        else if (occupied[slot]) vm.expectRevert(Tree.SlotTaken.selector);
        tree.buy{value: payment}(slot, kind, color, wish, referrer);
        if (phase != 0 || occupied[slot]) return;

        uint256 gift = payment * 85 / 100;
        if (buyer != referrer && slots[referrer].length > 0) {
            credit[referrer] += payment / 4;
            gift = payment * 3 / 5;
        }
        credit[BENEFICIARY] += payment / 10 + payment / 20;
        gifts += gift;
        contribution[buyer] += gift;
        occupied[slot] = true;
        slots[buyer].push(slot);
        purchases.push(Purchase(slot, kind, color, wish, buyer));
        if (withWish && !entered[buyer]) recordWish(buyer, wish);
    }

    function freeWish(uint8 seed) external {
        address author = actor(seed);
        vm.prank(author);
        if (phase != 0) vm.expectRevert(Tree.NotOpen.selector);
        else if (entered[author]) vm.expectRevert(Tree.AlreadyEntered.selector);
        tree.submitWish("free entry");
        if (phase == 0 && !entered[author]) recordWish(author, "free entry");
    }

    function advance(uint8 chance) external {
        // Let randomized sequences accumulate entries before exercising the boundary transitions.
        if (chance % 10 != 0) return;
        if (phase == 0) {
            phase = 1;
            vm.warp(deadline);
        } else if (phase == 1) {
            phase = 2;
            vm.warp(timeout);
        }
    }

    function declare(uint8 chance) external {
        if (chance % 4 != 0) return;
        bool allowed = phase == 1 && !settled && !declared && !refundCredited;
        vm.prank(JUDGE);
        if (!allowed) vm.expectRevert(Tree.RefundUnavailable.selector);
        tree.declareShortfall();
        if (allowed) declared = true;
    }

    function settle(uint8 offset) external {
        bool allowed = phase == 1 && entries.length >= 10 && !declared && !settled;
        uint256[10] memory ids;
        if (allowed) {
            for (uint256 i; i < 10; ++i) {
                ids[i] = (uint256(offset) + i) % entries.length;
            }
        }
        vm.prank(JUDGE);
        if (!allowed) vm.expectRevert(Tree.SettlementUnavailable.selector);
        tree.settle(ids);
        if (!allowed) return;

        uint256 first = gifts * 3333 / 10_000;
        uint256 third = gifts * 1111 / 10_000;
        credit[entries[ids[0]].author] += first;
        credit[entries[ids[2]].author] += third;
        credit[entries[ids[7]].author] += gifts - first - third;
        gifts = 0;
        settled = true;
    }

    function refund(uint8 seed) external {
        address buyer = actor(seed);
        uint256 gift = contribution[buyer];
        bool available = modelRefundsAvailable();
        vm.prank(buyer);
        if (!available) vm.expectRevert(Tree.RefundUnavailable.selector);
        else if (gift == 0) vm.expectRevert(Tree.NothingToClaim.selector);
        tree.refund();
        if (!available || gift == 0) return;

        refundCredited = true;
        contribution[buyer] = 0;
        gifts -= gift;
        credit[buyer] += gift;
    }

    function claim(uint8 seed) external {
        address account = seed % 4 == 0 ? BENEFICIARY : actor(seed);
        uint256 amount = credit[account];
        uint256 beforeBalance = account.balance;
        vm.prank(account);
        if (amount == 0) vm.expectRevert(Tree.NothingToClaim.selector);
        tree.claim();
        credit[account] = 0;
        assertEq(account.balance - beforeBalance, amount);
    }

    function forceEther(uint96 amount) external {
        vm.deal(address(this), amount);
        new ForceEther{value: amount}(payable(address(tree)));
        surplus += amount;
    }

    function assertModel() external view {
        bool available = modelRefundsAvailable();
        assertEq(tree.refundsAvailable(), available);
        assertEq(tree.shortfallDeclared(), declared);
        Tree.Outcome expected = Tree.Outcome.Pending;
        if (settled) expected = Tree.Outcome.Settled;
        else if (refundCredited || (declared && !deferred)) expected = Tree.Outcome.Refunding;
        assertEq(uint8(tree.outcome()), uint8(expected));

        uint256 pull = credit[BENEFICIARY];
        assertEq(tree.claimable(BENEFICIARY), pull);
        for (uint256 i; i < ACTORS; ++i) {
            address account = actor(i);
            assertEq(tree.claimable(account), credit[account]);
            assertEq(tree.treasuryContribution(account), contribution[account]);
            assertEq(tree.refundableAmount(account), available ? contribution[account] : 0);
            assertEq(tree.hasWish(account), entered[account]);
            assertEq(abi.encode(tree.slotsOf(account)), abi.encode(slots[account]));
            pull += credit[account];
        }
        (uint256 actualGifts, uint256 actualPull, uint256 reserve) = tree.reserveLiabilities();
        assertEq(actualGifts, gifts);
        assertEq(actualPull, pull);
        assertEq(reserve, gifts + pull);
        assertGe(address(tree).balance, reserve);
        assertEq(address(tree).balance, reserve + surplus);

        assertEq(tree.ornamentCount(), purchases.length);
        Tree.Ornament[] memory ornaments = tree.ornamentsPage(0, type(uint256).max);
        assertEq(ornaments.length, purchases.length);
        for (uint256 i; i < purchases.length; ++i) {
            Purchase storage item = purchases[i];
            assertEq(
                abi.encode(ornaments[i]),
                abi.encode(Tree.Ornament(item.buyer, item.kind, item.color, item.slot, item.wish))
            );
            (address owner, uint8 kind, uint24 color, uint16 slot, string memory wish) = tree.ornaments(item.slot);
            assertEq(
                abi.encode(owner, kind, color, slot, wish),
                abi.encode(item.buyer, item.kind, item.color, item.slot, item.wish)
            );
        }
        assertEq(tree.wishCount(), entries.length);
        Tree.Wish[] memory page = tree.wishesPage(0, type(uint256).max);
        assertEq(abi.encode(page), abi.encode(entries));
    }

    function actor(uint256 seed) private pure returns (address) {
        return address(uint160(0x1000 + seed % ACTORS));
    }

    function recordWish(address who, string memory wish) private {
        entered[who] = true;
        entries.push(Tree.Wish(who, wish));
    }

    function modelRefundsAvailable() private view returns (bool) {
        if (settled || phase == 0) return false;
        if (phase == 2) return true;
        return !deferred && (entries.length < 10 || declared);
    }
}

abstract contract V2ReserveInvariant is Test {
    V2ReserveModel private model;

    function startModel(Tree.FailureRule rule) internal {
        model = new V2ReserveModel(rule);
        targetContract(address(model));
    }

    function testModelSettlementWithMixedEntries() public {
        model.buy(10, 0, 0, 0, true);
        model.buy(11, 10, 1, 6, false);
        model.buy(9, 10, 1, 3, true); // Same slot, distinct buyer.
        for (uint8 i; i < 9; ++i) {
            model.freeWish(i);
        }
        model.assertModel();
        model.advance(0);
        model.settle(0);
        model.claim(10); // Referrer and first winner.
        model.claim(10);
        model.advance(0);
        model.refund(11);
        model.assertModel();
    }

    function testModelTimeoutRefundsWithSurplus() public {
        model.buy(1, 0, 0, 4, false);
        model.buy(2, 1, 1, 2, true);
        model.forceEther(9);
        model.advance(0);
        model.declare(0);
        model.assertModel();
        model.advance(0);
        model.refund(1);
        model.refund(2);
        model.refund(2);
        model.claim(1);
        model.claim(2);
        model.claim(0); // Beneficiary.
        model.assertModel();
    }

    function assertModel() internal view {
        model.assertModel();
    }
}

contract V2ImmediateReserveInvariant is V2ReserveInvariant {
    function setUp() public {
        startModel(Tree.FailureRule.RefundBuyers);
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 100
    /// forge-config: default.invariant.fail-on-revert = true
    function invariant_ExactReservesAndStableHistory() public view {
        assertModel();
    }
}

contract V2DeferredReserveInvariant is V2ReserveInvariant {
    function setUp() public {
        startModel(Tree.FailureRule.RefundAtSettlementEnd);
    }

    /// forge-config: default.invariant.runs = 128
    /// forge-config: default.invariant.depth = 100
    /// forge-config: default.invariant.fail-on-revert = true
    function invariant_ExactReservesAndStableHistory() public view {
        assertModel();
    }
}
