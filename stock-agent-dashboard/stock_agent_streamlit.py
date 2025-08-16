import streamlit as st
import pandas as pd
import json
from datetime import datetime, date
import io
import base64

# Page configuration
st.set_page_config(
    page_title="Stock Agent – Path B",
    page_icon="📈",
    layout="wide",
    initial_sidebar_state="expanded"
)

# Custom CSS for better styling
st.markdown("""
<style>
    .main-header {
        font-size: 2.5rem;
        font-weight: bold;
        text-align: center;
        margin-bottom: 2rem;
        color: #1f2937;
    }
    .metric-card {
        background-color: white;
        padding: 1rem;
        border-radius: 0.5rem;
        box-shadow: 0 1px 3px 0 rgba(0, 0, 0, 0.1);
        margin-bottom: 1rem;
    }
    .warning {
        background-color: #fef3c7;
        border: 1px solid #f59e0b;
        padding: 0.5rem;
        border-radius: 0.25rem;
        margin: 0.5rem 0;
    }
    .success {
        background-color: #d1fae5;
        border: 1px solid #10b981;
        padding: 0.5rem;
        border-radius: 0.25rem;
        margin: 0.5rem 0;
    }
</style>
""", unsafe_allow_html=True)

# Initialize session state
if 'settings' not in st.session_state:
    st.session_state.settings = {
        'capital': 100000,
        'riskRegular': 0.0075,
        'riskPenny': 0.005,
        'pennyCapPerPosition': 0.03,
        'totalPennyCap': 0.10
    }

if 'orders' not in st.session_state:
    st.session_state.orders = []

if 'positions' not in st.session_state:
    st.session_state.positions = []

# Helper functions
def format_currency(amount):
    return f"₹{amount:,.2f}"

def calculate_order_metrics(order, settings):
    risk_amt = settings['capital'] * (settings['riskPenny'] if order['isPenny'] else settings['riskRegular'])
    risk_per_share = order['triggerPrice'] - order['stopPrice']
    qty_risk = int(risk_amt / risk_per_share) if risk_per_share > 0 else 0
    penny_max_qty = int((settings['capital'] * settings['pennyCapPerPosition']) / order['triggerPrice']) if order['isPenny'] else 0
    final_qty = min(qty_risk, penny_max_qty) if order['isPenny'] else qty_risk
    notional = order['triggerPrice'] * final_qty
    order_text = f"BUY stop {order['triggerPrice']} SL {order['stopPrice']} T1 {order['targetPrice']} Qty {final_qty}"
    
    return {
        'riskAmt': risk_amt,
        'riskPerShare': risk_per_share,
        'qtyRisk': qty_risk,
        'pennyMaxQty': penny_max_qty,
        'finalQty': final_qty,
        'notional': notional,
        'orderText': order_text
    }

def get_penny_warning(new_notional, positions, settings):
    open_penny_notional = sum(
        p['entryNotional'] for p in positions 
        if p['isPenny'] and p['status'] == 'Open'
    )
    total_penny_notional = open_penny_notional + new_notional
    percentage = total_penny_notional / settings['capital']
    return {'percentage': percentage, 'isOverLimit': percentage > settings['totalPennyCap']}

def parse_signals(signals_text):
    lines = signals_text.strip().split('\n')
    new_orders = []
    
    for line in lines:
        parts = [p.strip() for p in line.split(',')]
        if len(parts) >= 5:
            symbol, is_penny_str, trigger, stop, target = parts[:5]
            date_val = parts[5] if len(parts) > 5 else datetime.now().strftime('%Y-%m-%d')
            
            try:
                order = {
                    'id': f"order_{len(st.session_state.orders)}_{datetime.now().timestamp()}",
                    'date': date_val,
                    'symbol': symbol.upper(),
                    'isPenny': is_penny_str.lower() == 'true',
                    'triggerPrice': float(trigger),
                    'stopPrice': float(stop),
                    'targetPrice': float(target)
                }
                new_orders.append(order)
            except ValueError:
                st.error(f"Invalid data in line: {line}")
    
    return new_orders

# Main app
def main():
    st.markdown('<h1 class="main-header">Stock Agent – Path B</h1>', unsafe_allow_html=True)
    
    # Sidebar for settings
    with st.sidebar:
        st.header("⚙️ Settings")
        
        st.session_state.settings['capital'] = st.number_input(
            "Capital (₹)", 
            min_value=1000, 
            value=st.session_state.settings['capital'],
            step=1000,
            format="%d"
        )
        
        st.session_state.settings['riskRegular'] = st.number_input(
            "Risk Regular", 
            min_value=0.0001, 
            value=st.session_state.settings['riskRegular'],
            step=0.0001,
            format="%.4f"
        )
        
        st.session_state.settings['riskPenny'] = st.number_input(
            "Risk Penny", 
            min_value=0.0001, 
            value=st.session_state.settings['riskPenny'],
            step=0.0001,
            format="%.4f"
        )
        
        st.session_state.settings['pennyCapPerPosition'] = st.number_input(
            "Penny Cap Per Position", 
            min_value=0.001, 
            value=st.session_state.settings['pennyCapPerPosition'],
            step=0.001,
            format="%.3f"
        )
        
        st.session_state.settings['totalPennyCap'] = st.number_input(
            "Total Penny Cap", 
            min_value=0.001, 
            value=st.session_state.settings['totalPennyCap'],
            step=0.001,
            format="%.3f"
        )
        
        # Export/Import functionality
        st.header("📁 Data Management")
        
        # Export all data
        if st.button("Export All Data"):
            data = {
                'settings': st.session_state.settings,
                'orders': st.session_state.orders,
                'positions': st.session_state.positions
            }
            json_str = json.dumps(data, indent=2)
            st.download_button(
                label="Download JSON",
                data=json_str,
                file_name=f"stock_agent_data_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json",
                mime="application/json"
            )
        
        # Import data
        uploaded_file = st.file_uploader("Import Data", type=['json'])
        if uploaded_file is not None:
            try:
                data = json.load(uploaded_file)
                if 'settings' in data:
                    st.session_state.settings.update(data['settings'])
                if 'orders' in data:
                    st.session_state.orders = data['orders']
                if 'positions' in data:
                    st.session_state.positions = data['positions']
                st.success("Data imported successfully!")
            except Exception as e:
                st.error(f"Error importing data: {e}")
    
    # Main content area
    col1, col2, col3, col4 = st.columns(4)
    
    # KPIs Card
    with col1:
        st.markdown('<div class="metric-card">', unsafe_allow_html=True)
        st.subheader("📊 KPIs")
        
        # Calculate KPIs
        open_positions = len([p for p in st.session_state.positions if p['status'] == 'Open'])
        realized_pnl = sum(
            (p['exitPrice'] - p['entryPrice']) * p['qty'] 
            for p in st.session_state.positions 
            if p['status'] == 'Closed'
        )
        unrealized_pnl = sum(
            (p['lastPrice'] - p['entryPrice']) * p['qty'] 
            for p in st.session_state.positions 
            if p['status'] == 'Open'
        )
        open_penny_notional = sum(
            p['entryNotional'] for p in st.session_state.positions 
            if p['isPenny'] and p['status'] == 'Open'
        )
        penny_notional_pct = open_penny_notional / st.session_state.settings['capital']
        
        st.metric("Starting Capital", format_currency(st.session_state.settings['capital']))
        st.metric("Open Positions", open_positions)
        st.metric("Realized P&L", format_currency(realized_pnl), 
                 delta=f"{realized_pnl:+.2f}" if realized_pnl != 0 else "0.00")
        st.metric("Unrealized P&L", format_currency(unrealized_pnl),
                 delta=f"{unrealized_pnl:+.2f}" if unrealized_pnl != 0 else "0.00")
        
        st.write(f"**Penny Notional %:** {(penny_notional_pct * 100):.2f}%")
        
        # Progress bar for penny notional
        progress_color = "red" if penny_notional_pct > st.session_state.settings['totalPennyCap'] else "green"
        st.progress(penny_notional_pct, text=f"{penny_notional_pct:.1%}")
        
        # Status badge
        if penny_notional_pct > st.session_state.settings['totalPennyCap']:
            st.error("OVER LIMIT")
        else:
            st.success("OK")
        
        st.markdown('</div>', unsafe_allow_html=True)
    
    # Orders Card
    with col2:
        st.markdown('<div class="metric-card">', unsafe_allow_html=True)
        st.subheader("📋 Orders")
        
        # Paste Signals
        signals_text = st.text_area(
            "Paste Signals",
            placeholder="SYMBOL, IsPenny, Trigger, Stop, Target, [Date]",
            height=100
        )
        
        if st.button("Parse Signals"):
            new_orders = parse_signals(signals_text)
            if new_orders:
                st.session_state.orders.extend(new_orders)
                st.success(f"Added {len(new_orders)} orders!")
                st.rerun()
        
        # Manual Add
        with st.expander("Manual Add Order"):
            col_a, col_b = st.columns(2)
            with col_a:
                order_date = st.date_input("Date", value=date.today())
                symbol = st.text_input("Symbol").upper()
            with col_b:
                is_penny = st.checkbox("Is Penny")
                trigger = st.number_input("Trigger", min_value=0.01, step=0.01)
                stop = st.number_input("Stop", min_value=0.01, step=0.01)
                target = st.number_input("Target", min_value=0.01, step=0.01)
            
            if st.button("Add Order"):
                if symbol and trigger and stop and target:
                    order = {
                        'id': f"order_{len(st.session_state.orders)}_{datetime.now().timestamp()}",
                        'date': order_date.strftime('%Y-%m-%d'),
                        'symbol': symbol,
                        'isPenny': is_penny,
                        'triggerPrice': trigger,
                        'stopPrice': stop,
                        'targetPrice': target
                    }
                    st.session_state.orders.append(order)
                    st.success("Order added!")
                    st.rerun()
                else:
                    st.error("Please fill all fields")
        
        # CSV Import/Export
        if st.session_state.orders:
            csv_data = pd.DataFrame(st.session_state.orders)
            csv = csv_data.to_csv(index=False)
            st.download_button(
                "Export Orders CSV",
                csv,
                "orders.csv",
                "text/csv"
            )
        
        # Move to Positions
        if st.session_state.orders:
            if st.button("Move Orders → Positions"):
                for order in st.session_state.orders:
                    metrics = calculate_order_metrics(order, st.session_state.settings)
                    position = {
                        'id': f"pos_{len(st.session_state.positions)}_{datetime.now().timestamp()}",
                        'date': order['date'],
                        'symbol': order['symbol'],
                        'isPenny': order['isPenny'],
                        'entryPrice': order['triggerPrice'],
                        'stopPrice': order['stopPrice'],
                        'targetPrice': order['targetPrice'],
                        'qty': metrics['finalQty'],
                        'entryNotional': metrics['notional'],
                        'lastPrice': order['triggerPrice'],
                        'exitPrice': 0,
                        'status': 'Open'
                    }
                    st.session_state.positions.append(position)
                
                st.session_state.orders = []
                st.success("Orders moved to positions!")
                st.rerun()
        
        st.markdown('</div>', unsafe_allow_html=True)
    
    # Positions Card
    with col3:
        st.markdown('<div class="metric-card">', unsafe_allow_html=True)
        st.subheader("📈 Positions")
        
        if st.session_state.positions:
            csv_data = pd.DataFrame(st.session_state.positions)
            csv = csv_data.to_csv(index=False)
            st.download_button(
                "Export Positions CSV",
                csv,
                "positions.csv",
                "text/csv"
            )
        
        st.markdown('</div>', unsafe_allow_html=True)
    
    # Settings Card
    with col4:
        st.markdown('<div class="metric-card">', unsafe_allow_html=True)
        st.subheader("⚙️ Current Settings")
        
        st.write(f"**Capital:** {format_currency(st.session_state.settings['capital'])}")
        st.write(f"**Risk Regular:** {st.session_state.settings['riskRegular']:.4f}")
        st.write(f"**Risk Penny:** {st.session_state.settings['riskPenny']:.4f}")
        st.write(f"**Penny Cap Per Position:** {st.session_state.settings['pennyCapPerPosition']:.3f}")
        st.write(f"**Total Penny Cap:** {st.session_state.settings['totalPennyCap']:.3f}")
        
        st.markdown('</div>', unsafe_allow_html=True)
    
    # Orders Table
    if st.session_state.orders:
        st.header("📋 Orders Table")
        
        # Calculate metrics for each order
        orders_data = []
        for order in st.session_state.orders:
            metrics = calculate_order_metrics(order, st.session_state.settings)
            penny_warning = get_penny_warning(metrics['notional'], st.session_state.positions, st.session_state.settings)
            
            orders_data.append({
                'Date': order['date'],
                'Symbol': order['symbol'],
                'IsPenny': 'Yes' if order['isPenny'] else 'No',
                'Trigger': order['triggerPrice'],
                'Stop': order['stopPrice'],
                'Target': order['targetPrice'],
                'RiskAmt': format_currency(metrics['riskAmt']),
                'RiskPerShare': f"{metrics['riskPerShare']:.2f}",
                'QtyRisk': metrics['qtyRisk'],
                'PennyMaxQty': metrics['pennyMaxQty'] if order['isPenny'] else '-',
                'FinalQty': metrics['finalQty'],
                'Notional': format_currency(metrics['notional']),
                'OrderText': metrics['orderText'],
                'Warning': 'OVER LIMIT' if penny_warning['isOverLimit'] else 'OK'
            })
        
        df_orders = pd.DataFrame(orders_data)
        
        # Highlight over-limit rows
        def highlight_over_limit(row):
            if row['Warning'] == 'OVER LIMIT':
                return ['background-color: #fecaca'] * len(row)
            return [''] * len(row)
        
        st.dataframe(
            df_orders.style.apply(highlight_over_limit, axis=1),
            use_container_width=True,
            hide_index=True
        )
        
        # Warning message
        if any(order['Warning'] == 'OVER LIMIT' for order in orders_data):
            st.warning("⚠️ Penny stocks with red background exceed the penny cap limit")
    
    # Positions Table
    if st.session_state.positions:
        st.header("📈 Positions Table")
        
        # Create editable dataframe for positions
        positions_data = []
        for pos in st.session_state.positions:
            unrealized_pnl = (pos['lastPrice'] - pos['entryPrice']) * pos['qty'] if pos['status'] == 'Open' else 0
            realized_pnl = (pos['exitPrice'] - pos['entryPrice']) * pos['qty'] if pos['status'] == 'Closed' else 0
            r_multiple = (pos['exitPrice'] - pos['entryPrice']) / (pos['entryPrice'] - pos['stopPrice']) if pos['status'] == 'Closed' and (pos['entryPrice'] - pos['stopPrice']) > 0 else 0
            
            positions_data.append({
                'Date': pos['date'],
                'Symbol': pos['symbol'],
                'IsPenny': pos['isPenny'],
                'Entry Price': pos['entryPrice'],
                'Stop': pos['stopPrice'],
                'Target': pos['targetPrice'],
                'Qty': pos['qty'],
                'Entry Notional': format_currency(pos['entryNotional']),
                'Last Price': pos['lastPrice'],
                'Exit Price': pos['exitPrice'],
                'Status': pos['status'],
                'Unrealized P&L': format_currency(unrealized_pnl),
                'Realized P&L': format_currency(realized_pnl),
                'R-Multiple': f"{r_multiple:.2f}" if pos['status'] == 'Closed' else '-'
            })
        
        df_positions = pd.DataFrame(positions_data)
        st.dataframe(df_positions, use_container_width=True, hide_index=True)
        
        # Position management
        col_a, col_b = st.columns(2)
        
        with col_a:
            if st.button("Clear Closed Positions"):
                st.session_state.positions = [p for p in st.session_state.positions if p['status'] == 'Open']
                st.success("Closed positions cleared!")
                st.rerun()
        
        with col_b:
            if st.button("Clear All Positions"):
                if st.checkbox("Confirm deletion"):
                    st.session_state.positions = []
                    st.success("All positions cleared!")
                    st.rerun()

if __name__ == "__main__":
    main()
